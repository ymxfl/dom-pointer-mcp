import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';

export const DAEMON_LOG_BYTES = 2 * 1024 * 1024;
export const DAEMON_LOG_BACKUPS = 3;

export type FileExists = (candidate: string) => Promise<boolean>;

export type DaemonProcessHandle = {
  readonly pid: number;
  readonly exited: Promise<void>;
};

export class DaemonScriptNotFoundError extends Error {
  public readonly name = 'DaemonScriptNotFoundError';

  public constructor(readonly searchedFrom: string) {
    super(`Cannot find dist/daemon.cjs from ${searchedFrom}`);
  }
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && error.code === code;
}

async function pathExists(candidate: string): Promise<boolean> {
  try {
    await fs.access(candidate);
    return true;
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return false;
    throw error;
  }
}

export async function resolveDaemonScript(
  moduleDirectory: string,
  exists: FileExists = pathExists,
): Promise<string> {
  const candidates = [
    path.join(moduleDirectory, 'daemon.cjs'),
    path.resolve(moduleDirectory, 'dist/daemon.cjs'),
    path.resolve(moduleDirectory, '../dist/daemon.cjs'),
    path.resolve(moduleDirectory, '../../dist/daemon.cjs'),
  ];
  const availability = await Promise.all(candidates.map((candidate) => exists(candidate)));
  const foundIndex = availability.findIndex((available) => available);
  const found = candidates[foundIndex];
  if (foundIndex < 0 || found === undefined) throw new DaemonScriptNotFoundError(moduleDirectory);
  return found;
}

async function renameIfPresent(source: string, destination: string): Promise<void> {
  try {
    await fs.rename(source, destination);
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error;
  }
}

export async function rotateDaemonLog(
  logPath: string,
  maximumBytes = DAEMON_LOG_BYTES,
  backups = DAEMON_LOG_BACKUPS,
): Promise<void> {
  let size: number;
  try {
    size = (await fs.stat(logPath)).size;
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return;
    throw error;
  }
  if (size < maximumBytes) return;

  await fs.rm(`${logPath}.${backups}`, { force: true });
  for (let index = backups - 1; index >= 1; index -= 1) {
    await renameIfPresent(`${logPath}.${index}`, `${logPath}.${index + 1}`);
  }
  await renameIfPresent(logPath, `${logPath}.1`);
}

export async function spawnDetachedDaemon(
  scriptPath: string,
  logPath: string,
  environment: NodeJS.ProcessEnv = process.env,
): Promise<DaemonProcessHandle> {
  await fs.mkdir(path.dirname(logPath), { recursive: true, mode: 0o700 });
  await rotateDaemonLog(logPath);
  const logFile = await fs.open(logPath, 'a', 0o600);
  try {
    const child = spawn(process.execPath, [scriptPath], {
      detached: true,
      env: environment,
      stdio: ['ignore', logFile.fd, logFile.fd],
    });
    if (child.pid === undefined) throw new DaemonScriptNotFoundError(scriptPath);
    const exited = new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
      child.once('error', () => resolve());
    });
    child.unref();
    return { pid: child.pid, exited };
  } finally {
    await logFile.close();
  }
}
