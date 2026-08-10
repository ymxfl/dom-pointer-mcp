import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import type { RuntimePaths } from './paths';
import { DEFAULT_PORT, RUNTIME_PATHS } from './paths';

export type Language = 'zh' | 'en';

export type RuntimeConfig = {
  readonly lang: Language;
  readonly websocketPort: number;
};

export const DEFAULT_RUNTIME_CONFIG: RuntimeConfig = {
  lang: 'zh',
  websocketPort: DEFAULT_PORT,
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

export function normalizeRuntimeConfig(value: unknown): RuntimeConfig {
  if (!isRecord(value)) return DEFAULT_RUNTIME_CONFIG;

  const lang = value.lang === 'en' || value.lang === 'zh'
    ? value.lang
    : DEFAULT_RUNTIME_CONFIG.lang;
  const configuredPort = value.websocketPort;
  const validPort = typeof configuredPort === 'number'
    && Number.isInteger(configuredPort)
    && configuredPort >= 1
    && configuredPort <= 65535;
  const websocketPort = validPort && configuredPort !== 7007
    ? configuredPort
    : DEFAULT_PORT;

  return { lang, websocketPort };
}

export async function readRuntimeConfig(
  paths: RuntimePaths = RUNTIME_PATHS,
): Promise<RuntimeConfig> {
  let content: string;
  try {
    content = await fs.readFile(paths.configPath, 'utf8');
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return DEFAULT_RUNTIME_CONFIG;
    throw error;
  }

  try {
    const value: unknown = JSON.parse(content);
    return normalizeRuntimeConfig(value);
  } catch (error) {
    if (error instanceof SyntaxError) return DEFAULT_RUNTIME_CONFIG;
    throw error;
  }
}

export async function writeRuntimeConfig(
  config: RuntimeConfig,
  paths: RuntimePaths = RUNTIME_PATHS,
): Promise<void> {
  const normalized = normalizeRuntimeConfig(config);
  const temporaryPath = `${paths.configPath}.${process.pid}.${randomUUID()}.tmp`;
  await fs.mkdir(paths.baseDir, { recursive: true, mode: 0o700 });
  await fs.chmod(paths.baseDir, 0o700);

  try {
    await fs.writeFile(temporaryPath, `${JSON.stringify(normalized, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    await fs.rename(temporaryPath, paths.configPath);
  } finally {
    await fs.rm(temporaryPath, { force: true });
  }
}

export async function saveLanguage(
  lang: Language,
  paths: RuntimePaths = RUNTIME_PATHS,
): Promise<void> {
  const current = await readRuntimeConfig(paths);
  await writeRuntimeConfig({ ...current, lang }, paths);
}
