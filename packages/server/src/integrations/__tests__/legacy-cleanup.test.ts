import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { cleanupLegacyDomPointerMcp } from '../legacy-cleanup';

async function write(
  homeDirectory: string,
  relativePath: readonly string[],
  content: string,
): Promise<void> {
  const filePath = path.join(homeDirectory, ...relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

describe('legacy dom-pointer MCP cleanup', () => {
  let homeDirectory: string;

  beforeEach(async () => {
    homeDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-home-'));
  });

  afterEach(async () => {
    await fs.rm(homeDirectory, { recursive: true, force: true });
  });

  it('removes only dom-pointer keys from known JSON configs and is idempotent', async () => {
    // Given known configs containing pointer and unrelated data
    const fixtures = [
      { path: ['.claude.json'], container: 'mcpServers' },
      { path: ['.cursor', 'mcp.json'], container: 'mcpServers' },
      { path: ['.codeium', 'windsurf', 'mcp_config.json'], container: 'mcpServers' },
      { path: ['.config', 'opencode', 'opencode.json'], container: 'mcp' },
    ] as const;
    await Promise.all(fixtures.map(({ path: relativePath, container }) => write(
      homeDirectory,
      relativePath,
      JSON.stringify({ untouched: true, [container]: { other: { command: 'keep' }, 'dom-pointer': { command: 'old' } } }),
    )));
    const removeClaudeMcp = jest.fn().mockResolvedValue(true);

    // When cleanup runs twice
    const first = await cleanupLegacyDomPointerMcp({ homeDirectory, removeClaudeMcp });
    const second = await cleanupLegacyDomPointerMcp({ homeDirectory, removeClaudeMcp });

    // Then only the target entries change and the second pass reports no file changes
    expect(first.ok).toBe(true);
    expect(first.changedPaths).toHaveLength(4);
    expect(second.changedPaths).toEqual([]);
    expect(removeClaudeMcp).toHaveBeenCalledTimes(2);
    await Promise.all(fixtures.map(async ({ path: relativePath, container }) => {
      const parsed = JSON.parse(await fs.readFile(path.join(homeDirectory, ...relativePath), 'utf8'));
      expect(parsed.untouched).toBe(true);
      expect(parsed[container]).toEqual({ other: { command: 'keep' } });
    }));
  });

  it('removes the exact Codex table including nested env while preserving neighbors', async () => {
    // Given a Codex config with target, nested env, and similarly named tables
    const configPath = ['.codex', 'config.toml'] as const;
    await write(homeDirectory, configPath, [
      'title = "keep"',
      '[mcp_servers.dom-pointer]',
      'command = "old"',
      '[mcp_servers.dom-pointer.env]',
      'MCP_POINTER_PORT = "7007"',
      '[mcp_servers.dom-pointer-extra]',
      'command = "keep-extra"',
      '[mcp_servers.other]',
      'command = "keep"',
      '',
    ].join('\n'));

    // When cleanup runs
    await cleanupLegacyDomPointerMcp({ homeDirectory });

    // Then only the exact target table tree is absent
    const content = await fs.readFile(path.join(homeDirectory, ...configPath), 'utf8');
    expect(content).not.toContain('[mcp_servers.dom-pointer]');
    expect(content).not.toContain('[mcp_servers.dom-pointer.env]');
    expect(content).toContain('[mcp_servers.dom-pointer-extra]');
    expect(content).toContain('[mcp_servers.other]');
    expect(content).toContain('title = "keep"');
  });

  it('deletes only a clearly generated generic legacy file', async () => {
    // Given one exact generated file
    const genericPath = ['.agents', 'mcp-pointed.json'] as const;
    const generated = JSON.stringify({
      mcpServers: {
        'dom-pointer': {
          command: 'dom-pointer-mcp',
          args: ['start'],
          env: { MCP_POINTER_PORT: '7007' },
        },
      },
    }, null, 2);
    await write(homeDirectory, genericPath, generated);

    // When cleanup runs
    const removed = await cleanupLegacyDomPointerMcp({ homeDirectory });

    // Then the generated file is removed without a backup
    expect(removed.removedGenericFile).toBe(true);
    await expect(fs.access(path.join(homeDirectory, ...genericPath))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(fs.access(`${path.join(homeDirectory, ...genericPath)}.bak`)).rejects.toMatchObject({ code: 'ENOENT' });

    // Given a user-extended replacement at the same path
    await write(homeDirectory, genericPath, JSON.stringify({
      mcpServers: { 'dom-pointer': { command: 'custom' } },
      owner: 'user',
    }));

    // When cleanup runs again, then the ambiguous file is preserved
    const preserved = await cleanupLegacyDomPointerMcp({ homeDirectory });
    expect(preserved.removedGenericFile).toBe(false);
    await expect(fs.access(path.join(homeDirectory, ...genericPath))).resolves.toBeUndefined();
  });

  it('treats an injected Claude CLI removal failure as best effort', async () => {
    // Given an injected remover that models an unavailable Claude CLI
    const removeClaudeMcp = jest.fn().mockRejectedValue(new Error('unavailable'));

    // When cleanup runs without any on-disk legacy config
    const result = await cleanupLegacyDomPointerMcp({ homeDirectory, removeClaudeMcp });

    // Then cleanup succeeds and reports that the CLI entry was not removed
    expect(result.ok).toBe(true);
    expect(result.claudeCliRemoved).toBe(false);
    expect(removeClaudeMcp).toHaveBeenCalledTimes(1);
  });
});
