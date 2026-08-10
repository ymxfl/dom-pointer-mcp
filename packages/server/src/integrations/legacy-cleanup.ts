import fs from 'fs/promises';
import os from 'os';
import path from 'path';

type JsonConfig = {
  readonly relativePath: readonly string[];
  readonly container: 'mcpServers' | 'mcp';
};

const JSON_CONFIGS: readonly JsonConfig[] = [
  { relativePath: ['.claude.json'], container: 'mcpServers' },
  { relativePath: ['.cursor', 'mcp.json'], container: 'mcpServers' },
  { relativePath: ['.codeium', 'windsurf', 'mcp_config.json'], container: 'mcpServers' },
  { relativePath: ['.config', 'opencode', 'opencode.json'], container: 'mcp' },
] as const;

const CODEX_CONFIG_PATH = ['.codex', 'config.toml'] as const;
const GENERIC_CONFIG_PATH = ['.agents', 'mcp-pointed.json'] as const;

export type LegacyCleanupOptions = {
  readonly homeDirectory?: string;
  readonly removeClaudeMcp?: () => Promise<boolean>;
};

export type LegacyCleanupResult = {
  readonly ok: true;
  readonly changedPaths: readonly string[];
  readonly removedGenericFile: boolean;
  readonly claudeCliRemoved: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingFile(error: unknown): boolean {
  return isRecord(error) && error.code === 'ENOENT';
}

async function readOptional(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw error;
  }
}

function removeJsonMcpEntry(text: string, containerName: JsonConfig['container']): string | null {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) return null;
  const container = parsed[containerName];
  if (!isRecord(container) || !Object.hasOwn(container, 'dom-pointer')) return null;
  const remainingServers = Object.fromEntries(
    Object.entries(container).filter(([serverName]) => serverName !== 'dom-pointer'),
  );
  return JSON.stringify({ ...parsed, [containerName]: remainingServers }, null, 2);
}

export function removeLegacyCodexMcp(text: string): string | null {
  const lines = text.split('\n');
  const targetHeader = /^\s*\[mcp_servers\.dom-pointer(?:\.[A-Za-z0-9_-]+)*\]\s*(?:#.*)?$/;
  const anyHeader = /^\s*\[/;
  const kept: string[] = [];
  let changed = false;
  let lineIndex = 0;

  while (lineIndex < lines.length) {
    const line = lines[lineIndex];
    if (line === undefined || !targetHeader.test(line)) {
      if (line !== undefined) kept.push(line);
      lineIndex += 1;
    } else {
      changed = true;
      lineIndex += 1;
      while (lineIndex < lines.length) {
        const candidate = lines[lineIndex];
        if (candidate !== undefined && anyHeader.test(candidate)) break;
        lineIndex += 1;
      }
    }
  }

  return changed ? kept.join('\n').replace(/\n{3,}/g, '\n\n') : null;
}

function isGeneratedGenericConfig(text: string): boolean {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed) || Object.keys(parsed).length !== 1) return false;
  const servers = parsed.mcpServers;
  if (!isRecord(servers) || Object.keys(servers).length !== 1) return false;
  const pointer = servers['dom-pointer'];
  if (!isRecord(pointer) || Object.keys(pointer).length !== 3) return false;
  const { args, env } = pointer;
  if (!Array.isArray(args)) return false;
  const [firstArg] = args;
  return pointer.command === 'dom-pointer-mcp'
    && args.length === 1
    && firstArg === 'start'
    && isRecord(env)
    && Object.keys(env).length === 1
    && typeof env.MCP_POINTER_PORT === 'string'
    && /^\d+$/.test(env.MCP_POINTER_PORT);
}

async function cleanJsonConfigs(homeDirectory: string): Promise<string[]> {
  const changedPaths = await Promise.all(JSON_CONFIGS.map(async (config) => {
    const filePath = path.join(homeDirectory, ...config.relativePath);
    const text = await readOptional(filePath);
    if (text === null) return null;
    const next = removeJsonMcpEntry(text, config.container);
    if (next === null) return null;
    await fs.writeFile(filePath, next, 'utf8');
    return filePath;
  }));
  return changedPaths.filter((filePath): filePath is string => filePath !== null);
}

async function cleanCodexConfig(homeDirectory: string): Promise<string | null> {
  const filePath = path.join(homeDirectory, ...CODEX_CONFIG_PATH);
  const text = await readOptional(filePath);
  if (text === null) return null;
  const next = removeLegacyCodexMcp(text);
  if (next === null) return null;
  await fs.writeFile(filePath, next, 'utf8');
  return filePath;
}

async function cleanGenericConfig(homeDirectory: string): Promise<boolean> {
  const filePath = path.join(homeDirectory, ...GENERIC_CONFIG_PATH);
  const text = await readOptional(filePath);
  if (text === null || !isGeneratedGenericConfig(text)) return false;
  await fs.unlink(filePath);
  return true;
}

async function removeClaudeMcpBestEffort(
  remover: LegacyCleanupOptions['removeClaudeMcp'],
): Promise<boolean> {
  if (remover === undefined) return false;
  try {
    return await remover();
  } catch (error) {
    if (error instanceof Error) return false;
    throw error;
  }
}

export async function cleanupLegacyDomPointerMcp(
  options: LegacyCleanupOptions = {},
): Promise<LegacyCleanupResult> {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const changedPaths = await cleanJsonConfigs(homeDirectory);
  const codexPath = await cleanCodexConfig(homeDirectory);
  if (codexPath !== null) changedPaths.push(codexPath);
  const removedGenericFile = await cleanGenericConfig(homeDirectory);
  const claudeCliRemoved = await removeClaudeMcpBestEffort(options.removeClaudeMcp);
  return {
    ok: true,
    changedPaths,
    removedGenericFile,
    claudeCliRemoved,
  };
}
