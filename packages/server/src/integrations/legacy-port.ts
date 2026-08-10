import fs from 'fs/promises';
import path from 'path';
import { DEFAULT_PORT } from '../runtime/paths';

export type LegacyAgent = 'claude' | 'cursor' | 'windsurf' | 'opencode' | 'codex' | 'agents';

export type LegacyPortCandidate = {
  readonly agent: LegacyAgent;
  readonly port: number;
  readonly sourcePath: string;
};

export type LegacyPortConflict = {
  readonly selectedAgent: LegacyAgent;
  readonly selectedPort: number;
  readonly ignored: readonly Pick<LegacyPortCandidate, 'agent' | 'port'>[];
};

export type LegacyPortDiscovery = {
  readonly selectedPort: number | null;
  readonly candidates: readonly LegacyPortCandidate[];
  readonly conflict: LegacyPortConflict | null;
};

type JsonSource = {
  readonly agent: Exclude<LegacyAgent, 'codex'>;
  readonly relativePath: readonly string[];
  readonly container: 'mcpServers' | 'mcp';
};

const JSON_SOURCES: readonly JsonSource[] = [
  { agent: 'claude', relativePath: ['.claude.json'], container: 'mcpServers' },
  { agent: 'cursor', relativePath: ['.cursor', 'mcp.json'], container: 'mcpServers' },
  {
    agent: 'windsurf',
    relativePath: ['.codeium', 'windsurf', 'mcp_config.json'],
    container: 'mcpServers',
  },
  { agent: 'opencode', relativePath: ['.config', 'opencode', 'opencode.json'], container: 'mcp' },
  { agent: 'agents', relativePath: ['.agents', 'mcp-pointed.json'], container: 'mcpServers' },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasErrorCode(error: unknown, code: string): boolean {
  return isRecord(error) && error.code === code;
}

function parsePort(value: unknown): number | null {
  const parsed = typeof value === 'string' && /^\d+$/u.test(value) ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return null;
  }
  return parsed === 7007 ? DEFAULT_PORT : parsed;
}

async function readOptional(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return null;
    throw error;
  }
}

function extractJsonPort(text: string, containerName: JsonSource['container']): number | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (!isRecord(parsed)) return null;
  const container = parsed[containerName];
  if (!isRecord(container)) return null;
  const pointer = container['dom-pointer'];
  if (!isRecord(pointer) || !isRecord(pointer.env)) return null;
  return parsePort(pointer.env.MCP_POINTER_PORT);
}

function extractCodexPort(text: string): number | null {
  const result = text.split('\n').reduce<{
    readonly inPointerTree: boolean;
    readonly port: number | null;
  }>((state, line) => {
    if (state.port !== null) return state;
    const header = line.match(/^\s*\[([^\]]+)\]/u)?.[1];
    const inPointerTree = header === undefined
      ? state.inPointerTree
      : /^mcp_servers\.dom-pointer(?:\.|$)/u.test(header);
    if (!inPointerTree) return { inPointerTree, port: null };
    const value = line.match(/^\s*MCP_POINTER_PORT\s*=\s*["']?(\d+)["']?/u)?.[1];
    return { inPointerTree, port: parsePort(value) };
  }, { inPointerTree: false, port: null });
  return result.port;
}

export async function discoverLegacyMcpPorts(homeDirectory: string): Promise<LegacyPortDiscovery> {
  const jsonCandidates = await Promise.all(JSON_SOURCES.map(async (source) => {
    const sourcePath = path.join(homeDirectory, ...source.relativePath);
    const text = await readOptional(sourcePath);
    const port = text === null ? null : extractJsonPort(text, source.container);
    return port === null ? null : { agent: source.agent, port, sourcePath };
  }));
  const codexPath = path.join(homeDirectory, '.codex', 'config.toml');
  const codexText = await readOptional(codexPath);
  const codexPort = codexText === null ? null : extractCodexPort(codexText);
  const codexCandidate: LegacyPortCandidate | null = codexPort === null
    ? null
    : { agent: 'codex', port: codexPort, sourcePath: codexPath };
  const unordered = [...jsonCandidates, codexCandidate]
    .filter((candidate): candidate is LegacyPortCandidate => candidate !== null);
  const precedence: readonly LegacyAgent[] = [
    'claude', 'cursor', 'windsurf', 'opencode', 'codex', 'agents',
  ];
  const candidates = precedence.flatMap((agent) => (
    unordered.filter((item) => item.agent === agent)
  ));
  const custom = candidates.filter((candidate) => candidate.port !== DEFAULT_PORT);
  const selected = custom[0];
  const ignored = selected === undefined
    ? []
    : custom.filter((candidate) => candidate.port !== selected.port);
  const conflict = selected !== undefined && ignored.length > 0
    ? {
      selectedAgent: selected.agent,
      selectedPort: selected.port,
      ignored: ignored.map(({ agent, port }) => ({ agent, port })),
    }
    : null;
  return { selectedPort: selected?.port ?? null, candidates, conflict };
}
