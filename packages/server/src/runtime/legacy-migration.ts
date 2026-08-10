import { constants } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { normalizeRuntimeConfig } from './config-store';
import type { RuntimePaths } from './paths';
import { RUNTIME_PATHS } from './paths';

export type MigrationResult = {
  readonly copiedFiles: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasErrorCode(value: unknown, code: string): boolean {
  return typeof value === 'object'
    && value !== null
    && 'code' in value
    && value.code === code;
}

function rewritePaths(value: unknown, paths: RuntimePaths): unknown {
  if (typeof value === 'string') {
    const legacyPrefix = `${paths.legacyBaseDir}${path.sep}`;
    return value === paths.legacyBaseDir || value.startsWith(legacyPrefix)
      ? `${paths.baseDir}${value.slice(paths.legacyBaseDir.length)}`
      : value;
  }
  if (Array.isArray(value)) return value.map((item) => rewritePaths(item, paths));
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, rewritePaths(item, paths)]),
  );
}

async function copyFileIfAbsent(
  sourcePath: string,
  destinationPath: string,
  paths: RuntimePaths,
): Promise<number> {
  await fs.mkdir(path.dirname(destinationPath), { recursive: true, mode: 0o700 });
  await fs.chmod(path.dirname(destinationPath), 0o700);

  try {
    if (path.extname(sourcePath) === '.json') {
      const source = await fs.readFile(sourcePath, 'utf8');
      let content = source;
      try {
        const value: unknown = JSON.parse(source);
        const rewritten = rewritePaths(value, paths);
        const migrated = path.basename(sourcePath) === 'config.json'
          ? normalizeRuntimeConfig(rewritten)
          : rewritten;
        content = `${JSON.stringify(migrated, null, 2)}\n`;
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
      await fs.writeFile(destinationPath, content, { flag: 'wx', mode: 0o600 });
    } else {
      await fs.copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL);
      await fs.chmod(destinationPath, 0o600);
    }
    return 1;
  } catch (error) {
    if (hasErrorCode(error, 'EEXIST')) return 0;
    throw error;
  }
}

async function copyDirectory(
  sourceDir: string,
  destinationDir: string,
  paths: RuntimePaths,
): Promise<number> {
  const entries = await fs.readdir(sourceDir, { withFileTypes: true });
  return entries.reduce(async (copiedFilesPromise, entry) => {
    const copiedFiles = await copiedFilesPromise;
    const sourcePath = path.join(sourceDir, entry.name);
    const destinationPath = path.join(destinationDir, entry.name);
    if (entry.isDirectory()) {
      return copiedFiles + await copyDirectory(sourcePath, destinationPath, paths);
    }
    if (entry.isFile()) {
      return copiedFiles + await copyFileIfAbsent(sourcePath, destinationPath, paths);
    }
    return copiedFiles;
  }, Promise.resolve(0));
}

export async function migrateLegacyHome(
  paths: RuntimePaths = RUNTIME_PATHS,
): Promise<MigrationResult> {
  try {
    const copiedFiles = await copyDirectory(paths.legacyBaseDir, paths.baseDir, paths);
    return { copiedFiles };
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return { copiedFiles: 0 };
    throw error;
  }
}
