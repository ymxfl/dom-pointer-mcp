import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { writeAgentUsage } from '../agents-command';

describe('agent integration guidance', () => {
  it('writes concrete bilingual non-MCP instructions for supported agents', async () => {
    // Given
    const homeDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-agents-'));

    try {
      // When
      const usagePath = await writeAgentUsage(homeDirectory);
      const content = await fs.readFile(usagePath, 'utf8');

      // Then
      expect(content).toContain('OpenCode');
      expect(content).toContain('Claude Code');
      expect(content).toContain('Codex');
      expect(content.match(/dom-pointer pointed execute --json/gu)).toHaveLength(2);
      expect(content).not.toContain('MCP server');
    } finally {
      await fs.rm(homeDirectory, { recursive: true, force: true });
    }
  });
});
