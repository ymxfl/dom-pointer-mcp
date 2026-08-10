import path from 'path';
import { createRuntimePaths } from '../../runtime/paths';
import {
  createDaemonLifecycle,
  type DaemonLifecycleDependencies,
} from '../../services/daemon-lifecycle';
import type { DaemonStatus } from '../../services/daemon-client';

const RUNNING_STATUS: DaemonStatus = {
  pid: 41,
  version: '1.8.0',
  extensionConnected: false,
  uptime: 4,
};

function createDependencies(
  statuses: Array<DaemonStatus | null>,
): { readonly dependencies: DaemonLifecycleDependencies; readonly calls: string[] } {
  const calls: string[] = [];
  const paths = createRuntimePaths(path.join(path.sep, 'tmp', 'daemon-lifecycle-test'));
  const dependencies: DaemonLifecycleDependencies = {
    paths,
    readConfig: async () => ({ lang: 'en', websocketPort: 3210 }),
    client: {
      status: async () => statuses.shift() ?? null,
      shutdown: async () => { calls.push('shutdown'); },
    },
    version: '1.8.0',
    resolveScript: async () => '/package/dist/daemon.cjs',
    spawnDaemon: async () => { calls.push('spawn'); },
    delay: async () => {},
    startupAttempts: 4,
  };
  return { dependencies, calls };
}

describe('daemon lifecycle', () => {
  it('reuses a running daemon with the same version', async () => {
    // Given
    const { dependencies, calls } = createDependencies([RUNNING_STATUS]);

    // When
    const result = await createDaemonLifecycle(dependencies).start();

    // Then
    expect(result).toEqual({
      ok: true,
      command: 'start',
      action: 'already-running',
      port: 3210,
      pid: 41,
      version: '1.8.0',
    });
    expect(calls).toEqual([]);
  });

  it('restarts a daemon with a stale version before spawning', async () => {
    // Given
    const stale = { ...RUNNING_STATUS, version: '1.7.0' };
    const fresh = { ...RUNNING_STATUS, pid: 42 };
    const { dependencies, calls } = createDependencies([stale, null, fresh]);

    // When
    const result = await createDaemonLifecycle(dependencies).start();

    // Then
    expect(result.action).toBe('restarted');
    expect(result.pid).toBe(42);
    expect(calls).toEqual(['shutdown', 'spawn']);
  });

  it('stops idempotently when no daemon is running', async () => {
    // Given
    const { dependencies, calls } = createDependencies([null]);

    // When
    const result = await createDaemonLifecycle(dependencies).stop();

    // Then
    expect(result).toEqual({
      ok: true,
      command: 'stop',
      action: 'already-stopped',
      port: 3210,
      pid: null,
    });
    expect(calls).toEqual([]);
  });

  it('restarts by completing stop before start', async () => {
    // Given
    const fresh = { ...RUNNING_STATUS, pid: 52 };
    const { dependencies, calls } = createDependencies([RUNNING_STATUS, null, null, fresh]);

    // When
    const result = await createDaemonLifecycle(dependencies).restart();

    // Then
    expect(result).toEqual({
      ok: true,
      command: 'restart',
      action: 'restarted',
      port: 3210,
      pid: 52,
      version: '1.8.0',
    });
    expect(calls).toEqual(['shutdown', 'spawn']);
  });
});
