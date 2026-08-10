import fs from 'fs/promises';
import path from 'path';
import { readRuntimeConfig, type RuntimeConfig } from '../runtime/config-store';
import { RUNTIME_PATHS, type RuntimePaths } from '../runtime/paths';
import serverVersion from '../version';
import { createDaemonClient, type DaemonClient, type DaemonStatus } from './daemon-client';
import { resolveDaemonScript, spawnDetachedDaemon } from './daemon-process';

export type DaemonStatusResult = {
  readonly ok: true;
  readonly command: 'status';
  readonly running: boolean;
  readonly port: number;
  readonly pid: number | null;
  readonly version: string | null;
  readonly extensionConnected: boolean | null;
  readonly uptime: number | null;
};

export type DaemonStartResult = {
  readonly ok: true;
  readonly command: 'start' | 'restart';
  readonly action: 'started' | 'already-running' | 'restarted';
  readonly port: number;
  readonly pid: number;
  readonly version: string;
};

export type DaemonStopResult = {
  readonly ok: true;
  readonly command: 'stop';
  readonly action: 'stopped' | 'already-stopped';
  readonly port: number;
  readonly pid: number | null;
};

export type DaemonLogsResult = {
  readonly ok: true;
  readonly command: 'logs';
  readonly logPath: string;
  readonly lines: readonly string[];
};

export type DaemonLifecycle = {
  readonly start: () => Promise<DaemonStartResult>;
  readonly status: () => Promise<DaemonStatusResult>;
  readonly stop: () => Promise<DaemonStopResult>;
  readonly restart: () => Promise<DaemonStartResult>;
  readonly logs: (lineCount: number) => Promise<DaemonLogsResult>;
};

export type DaemonLifecycleDependencies = {
  readonly paths: RuntimePaths;
  readonly readConfig: () => Promise<RuntimeConfig>;
  readonly client: DaemonClient;
  readonly version: string;
  readonly resolveScript: () => Promise<string>;
  readonly spawnDaemon: (scriptPath: string, logPath: string) => Promise<unknown>;
  readonly delay: () => Promise<void>;
  readonly startupAttempts: number;
};

export class DaemonTransitionError extends Error {
  public readonly name = 'DaemonTransitionError';

  public constructor(readonly transition: 'start' | 'stop') {
    super(`Daemon did not complete ${transition}`);
  }
}

type StatusWaitResult =
  | { readonly matched: true; readonly status: DaemonStatus | null }
  | { readonly matched: false };

export function boundLogLineCount(lineCount: number): number {
  if (!Number.isFinite(lineCount)) return 100;
  return Math.min(1_000, Math.max(1, Math.trunc(lineCount)));
}

async function readLastLines(logPath: string, lineCount: number): Promise<readonly string[]> {
  let content: string;
  try {
    content = await fs.readFile(logPath, 'utf8');
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  const lines = content.split(/\r?\n/u);
  if (lines.at(-1) === '') lines.pop();
  return lines.slice(-boundLogLineCount(lineCount));
}

export function createDaemonLifecycle(
  dependencies: DaemonLifecycleDependencies,
): DaemonLifecycle {
  const waitForStatus = async (
    port: number,
    accept: (status: DaemonStatus | null) => boolean,
  ): Promise<StatusWaitResult> => {
    for (let attempt = 0; attempt < dependencies.startupAttempts; attempt += 1) {
      const status = await dependencies.client.status(port);
      if (accept(status)) return { matched: true, status };
      if (attempt + 1 < dependencies.startupAttempts) await dependencies.delay();
    }
    return { matched: false };
  };

  const stopRunning = async (port: number, status: DaemonStatus): Promise<DaemonStopResult> => {
    await dependencies.client.shutdown(port);
    const stopped = await waitForStatus(port, (current) => current === null);
    if (!stopped.matched) throw new DaemonTransitionError('stop');
    return {
      ok: true,
      command: 'stop',
      action: 'stopped',
      port,
      pid: status.pid,
    };
  };

  const startFromStopped = async (
    port: number,
    action: 'started' | 'restarted',
  ): Promise<DaemonStartResult> => {
    const scriptPath = await dependencies.resolveScript();
    await dependencies.spawnDaemon(scriptPath, dependencies.paths.daemonLogPath);
    const ready = await waitForStatus(
      port,
      (current) => current?.version === dependencies.version,
    );
    if (!ready.matched || ready.status === null) throw new DaemonTransitionError('start');
    const { status } = ready;
    return {
      ok: true,
      command: 'start',
      action,
      port,
      pid: status.pid,
      version: status.version,
    };
  };

  const start = async (): Promise<DaemonStartResult> => {
    const { websocketPort } = await dependencies.readConfig();
    const status = await dependencies.client.status(websocketPort);
    if (status?.version === dependencies.version) {
      return {
        ok: true,
        command: 'start',
        action: 'already-running',
        port: websocketPort,
        pid: status.pid,
        version: status.version,
      };
    }
    if (status !== null) await stopRunning(websocketPort, status);
    return startFromStopped(websocketPort, status === null ? 'started' : 'restarted');
  };

  const stop = async (): Promise<DaemonStopResult> => {
    const { websocketPort } = await dependencies.readConfig();
    const status = await dependencies.client.status(websocketPort);
    if (status === null) {
      return {
        ok: true,
        command: 'stop',
        action: 'already-stopped',
        port: websocketPort,
        pid: null,
      };
    }
    return stopRunning(websocketPort, status);
  };

  return {
    start,
    async status(): Promise<DaemonStatusResult> {
      const { websocketPort } = await dependencies.readConfig();
      const status = await dependencies.client.status(websocketPort);
      return {
        ok: true,
        command: 'status',
        running: status !== null,
        port: websocketPort,
        pid: status?.pid ?? null,
        version: status?.version ?? null,
        extensionConnected: status?.extensionConnected ?? null,
        uptime: status?.uptime ?? null,
      };
    },
    stop,
    async restart(): Promise<DaemonStartResult> {
      await stop();
      const result = await start();
      return { ...result, command: 'restart', action: 'restarted' };
    },
    async logs(lineCount): Promise<DaemonLogsResult> {
      return {
        ok: true,
        command: 'logs',
        logPath: dependencies.paths.daemonLogPath,
        lines: await readLastLines(dependencies.paths.daemonLogPath, lineCount),
      };
    },
  };
}

const defaultDependencies: DaemonLifecycleDependencies = {
  paths: RUNTIME_PATHS,
  readConfig: () => readRuntimeConfig(RUNTIME_PATHS),
  client: createDaemonClient(),
  version: serverVersion,
  resolveScript: () => resolveDaemonScript(path.dirname(process.argv[1] ?? process.cwd())),
  spawnDaemon: spawnDetachedDaemon,
  delay: () => new Promise((resolve) => { setTimeout(resolve, 100); }),
  startupAttempts: 50,
};

const defaultLifecycle = createDaemonLifecycle(defaultDependencies);

export function ensureDaemon(): Promise<DaemonStartResult> {
  return defaultLifecycle.start();
}

export function getDaemonLifecycle(): DaemonLifecycle {
  return defaultLifecycle;
}
