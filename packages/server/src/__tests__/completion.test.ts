import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  generateCompletion,
  installCompletions,
  publicCompletionCandidates,
} from '../completion';

describe('shell completion', () => {
  it.each(['bash', 'zsh'] as const)('generates %s completion for approved commands only', (shell) => {
    // Given / When
    const script = generateCompletion(shell);

    // Then
    expect(script).toContain('init browser agents daemon pointed completion');
    expect(script).not.toMatch(/\b(?:config|doctor|update|remove|joycode)\b/u);
  });

  it('publishes only approved domain and action candidates', () => {
    // Given / When / Then
    expect(publicCompletionCandidates).toEqual({
      domains: ['init', 'browser', 'agents', 'daemon', 'pointed', 'completion', 'help', 'version'],
      agents: ['init'],
      daemon: ['start', 'status', 'stop', 'restart', 'logs'],
      browser: expect.arrayContaining(['navigate', 'snapshot', 'click', 'network-get']),
      pointed: ['execute', 'get', 'list', 'use', 'clear', 'install'],
      completion: ['bash', 'zsh'],
    });
  });

  it.each(['bash', 'zsh'] as const)('suggests browser actions in %s', (shell) => {
    // Given / When
    const script = generateCompletion(shell);

    // Then
    expect(script).toMatch(/browser[\s\S]+navigate[\s\S]+network-get/u);
  });

  it('installs one idempotent managed block per supported shell', async () => {
    // Given
    const homeDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-completion-'));

    try {
      // When
      await installCompletions({ homeDirectory });
      await installCompletions({ homeDirectory });

      // Then
      const contents = await Promise.all(['.bashrc', '.zshrc'].map((name) => (
        fs.readFile(path.join(homeDirectory, name), 'utf8')
      )));
      expect(contents.every((content) => (
        content.match(/# >>> DOM Pointer completion >>>/gu)?.length === 1
      ))).toBe(true);
    } finally {
      await fs.rm(homeDirectory, { recursive: true, force: true });
    }
  });
});
