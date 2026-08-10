import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { discoverLegacyMcpPorts } from '../legacy-port';

async function writeJson(homeDirectory: string, relativePath: readonly string[], value: unknown) {
  const filePath = path.join(homeDirectory, ...relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value), 'utf8');
}

describe('legacy MCP port discovery', () => {
  let homeDirectory: string;

  beforeEach(async () => {
    homeDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-port-'));
  });

  afterEach(async () => {
    await fs.rm(homeDirectory, { recursive: true, force: true });
  });

  it('selects one custom port while normalizing legacy 7007', async () => {
    // Given
    await writeJson(homeDirectory, ['.claude.json'], {
      mcpServers: { 'dom-pointer': { env: { MCP_POINTER_PORT: '7007' } } },
    });
    await writeJson(homeDirectory, ['.cursor', 'mcp.json'], {
      mcpServers: { 'dom-pointer': { env: { MCP_POINTER_PORT: '18001' } } },
    });

    // When
    const result = await discoverLegacyMcpPorts(homeDirectory);

    // Then
    expect(result.selectedPort).toBe(18001);
    expect(result.conflict).toBeNull();
    expect(result.candidates.map((candidate) => candidate.port)).toEqual([17007, 18001]);
  });

  it('uses approved agent precedence and reports conflicting custom ports', async () => {
    // Given
    await writeJson(homeDirectory, ['.claude.json'], {
      mcpServers: { 'dom-pointer': { env: { MCP_POINTER_PORT: '18001' } } },
    });
    await writeJson(homeDirectory, ['.cursor', 'mcp.json'], {
      mcpServers: { 'dom-pointer': { env: { MCP_POINTER_PORT: '18002' } } },
    });

    // When
    const result = await discoverLegacyMcpPorts(homeDirectory);

    // Then
    expect(result.selectedPort).toBe(18001);
    expect(result.conflict).toMatchObject({ selectedAgent: 'claude', selectedPort: 18001 });
    expect(result.conflict?.ignored).toEqual([{ agent: 'cursor', port: 18002 }]);
  });
});
