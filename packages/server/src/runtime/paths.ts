import os from 'os';
import path from 'path';

export const DEFAULT_PORT = 17007;

export type RuntimePaths = {
  readonly baseDir: string;
  readonly configPath: string;
  readonly daemonLogPath: string;
  readonly legacyBaseDir: string;
  readonly screenshotsDir: string;
  readonly sharedStatePath: string;
};

export function createRuntimePaths(homeDirectory: string): RuntimePaths {
  const baseDir = path.join(homeDirectory, '.dom-pointer');
  return {
    baseDir,
    configPath: path.join(baseDir, 'config.json'),
    daemonLogPath: path.join(baseDir, 'daemon.log'),
    legacyBaseDir: path.join(homeDirectory, '.dom-pointer-mcp'),
    screenshotsDir: path.join(baseDir, 'screenshots'),
    sharedStatePath: path.join(baseDir, 'shared-state.json'),
  };
}

export const RUNTIME_PATHS = createRuntimePaths(os.homedir());
