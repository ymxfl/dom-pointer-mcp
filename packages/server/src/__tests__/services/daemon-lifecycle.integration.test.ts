import { createServer } from 'http';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createRuntimePaths } from '../../runtime/paths';
import { createDaemonClient } from '../../services/daemon-client';
import { createDaemonLifecycle } from '../../services/daemon-lifecycle';
import { spawnDetachedDaemon } from '../../services/daemon-process';

async function availablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected IP address');
  await new Promise<void>((resolve) => { server.close(() => resolve()); });
  return address.port;
}

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ESRCH') {
      return false;
    }
    throw error;
  }
}

describe('daemon lifecycle integration', () => {
  it('starts, inspects, and stops an isolated detached daemon', async () => {
    // Given
    const testHome = await fs.mkdtemp(path.join(os.tmpdir(), 'daemon-lifecycle-integration-'));
    const paths = createRuntimePaths(testHome);
    const port = await availablePort();
    const readyPath = path.join(testHome, 'ready');
    const stoppedPath = path.join(testHome, 'stopped');
    const fixturePath = path.join(__dirname, '..', 'fixtures', 'daemon-fixture.cjs');
    await fs.mkdir(paths.baseDir, { recursive: true });
    await fs.writeFile(paths.configPath, JSON.stringify({ lang: 'en', websocketPort: port }));
    let childPid: number | null = null;
    let resolveChildExit: (() => void) | undefined;
    const childExited = new Promise<void>((resolve) => { resolveChildExit = resolve; });
    const watcher = fs.watch(testHome)[Symbol.asyncIterator]();
    let pendingEvent = watcher.next();
    const waitForEvent = async (): Promise<void> => {
      await pendingEvent;
      pendingEvent = watcher.next();
    };
    const lifecycle = createDaemonLifecycle({
      paths,
      readConfig: async () => ({ lang: 'en', websocketPort: port }),
      client: createDaemonClient({ timeoutMilliseconds: 500 }),
      version: 'integration-version',
      resolveScript: async () => fixturePath,
      spawnDaemon: async (scriptPath, logPath) => {
        const childHandle = await spawnDetachedDaemon(scriptPath, logPath, {
          ...process.env,
          DOM_POINTER_TEST_PORT: String(port),
          DOM_POINTER_TEST_VERSION: 'integration-version',
          DOM_POINTER_TEST_READY: readyPath,
          DOM_POINTER_TEST_STOPPED: stoppedPath,
        });
        childPid = childHandle.pid;
        childHandle.exited.then(() => { resolveChildExit?.(); });
      },
      delay: waitForEvent,
      startupAttempts: 5,
    });

    try {
      // When
      const started = await lifecycle.start();
      const status = await lifecycle.status();
      const stopped = await lifecycle.stop();
      await childExited;

      // Then
      expect(started.action).toBe('started');
      expect(status).toMatchObject({ running: true, pid: started.pid });
      expect(stopped).toMatchObject({ action: 'stopped', pid: started.pid });
      expect(childPid).toBe(started.pid);
      expect(processExists(started.pid)).toBe(false);
    } finally {
      await fs.writeFile(path.join(testHome, 'close-watch'), '');
      await pendingEvent;
      await watcher.return?.();
      if (childPid !== null && processExists(childPid)) process.kill(childPid, 'SIGKILL');
      await fs.rm(testHome, { recursive: true, force: true });
    }
  });
});
