import { runInit, type InitDependencies } from '../init-command';
import type { AgentName } from '../integrations/agents';
import type { SkillInstallResult } from '../integrations/install';

describe('init orchestration', () => {
  it('persists a discovered legacy port before cleanup and reports conflicts', async () => {
    // Given
    const calls: string[] = [];
    const dependencies: InitDependencies = {
      migrate: async () => { calls.push('migrate'); return { copiedFiles: 0 }; },
      readConfig: async () => ({ lang: 'zh', websocketPort: 17007 }),
      discoverLegacyPorts: async () => {
        calls.push('discover');
        return {
          selectedPort: 18001,
          candidates: [
            { agent: 'claude', port: 18001, sourcePath: '/tmp/.claude.json' },
            { agent: 'cursor', port: 18002, sourcePath: '/tmp/.cursor/mcp.json' },
          ],
          conflict: {
            selectedAgent: 'claude',
            selectedPort: 18001,
            ignored: [{ agent: 'cursor', port: 18002 }],
          },
        };
      },
      writeConfig: async (config) => { calls.push(`config:${config.websocketPort}`); },
      deployExtension: async () => '/tmp/extension',
      writeUsage: async () => '/tmp/USAGE.md',
      selectAgents: async () => ['claude'],
      installSkills: async () => ({ ok: true, files: [] }),
      cleanupLegacy: async () => {
        calls.push('cleanup');
        return {
          ok: true, changedPaths: [], removedGenericFile: false, claudeCliRemoved: false,
        };
      },
      installCompletion: async () => [],
      startDaemon: async () => ({
        ok: true, command: 'start', action: 'started', port: 18001, pid: 42, version: '1.8.0',
      }),
      isTTY: true,
    };

    // When
    const result = await runInit({ allAgents: false }, dependencies);

    // Then
    expect(calls.slice(0, 3)).toEqual(['migrate', 'discover', 'config:18001']);
    expect(calls.indexOf('discover')).toBeLessThan(calls.indexOf('cleanup'));
    expect(result.portDiscovery.conflict).toMatchObject({ selectedAgent: 'claude' });
  });

  it('runs the approved migration and installation flow in order', async () => {
    // Given
    const calls: string[] = [];
    const dependencies: InitDependencies = {
      migrate: async () => { calls.push('migrate'); return { copiedFiles: 2 }; },
      readConfig: async () => ({ lang: 'zh', websocketPort: 17007 }),
      discoverLegacyPorts: async () => {
        calls.push('discover');
        return { selectedPort: null, candidates: [], conflict: null };
      },
      writeConfig: async () => { calls.push('config'); },
      deployExtension: async () => { calls.push('extension'); return '/tmp/extension'; },
      writeUsage: async () => { calls.push('usage'); return '/tmp/USAGE.md'; },
      selectAgents: async () => { calls.push('select'); return ['claude']; },
      installSkills: async () => { calls.push('skills'); return { ok: true, files: [] }; },
      cleanupLegacy: async () => {
        calls.push('cleanup');
        return {
          ok: true,
          changedPaths: [],
          removedGenericFile: false,
          claudeCliRemoved: false,
        };
      },
      installCompletion: async () => { calls.push('completion'); return []; },
      startDaemon: async () => {
        calls.push('daemon');
        return {
          ok: true,
          command: 'start',
          action: 'started',
          port: 17007,
          pid: 42,
          version: '1.8.0',
        };
      },
      isTTY: true,
    };

    // When
    const result = await runInit({ language: 'en', allAgents: false }, dependencies);

    // Then
    expect(result.ok).toBe(true);
    expect(calls).toEqual([
      'migrate', 'discover', 'config', 'extension', 'usage', 'select', 'skills', 'cleanup',
      'completion', 'daemon',
    ]);
  });

  it('installs all agents without prompting in non-TTY mode', async () => {
    // Given
    const selectAgents = jest.fn(async (): Promise<readonly AgentName[]> => ['claude']);
    const installSkills = jest.fn(async (): Promise<SkillInstallResult> => ({
      ok: true,
      files: [],
    }));
    const dependencies: InitDependencies = {
      migrate: async () => ({ copiedFiles: 0 }),
      readConfig: async () => ({ lang: 'zh', websocketPort: 17007 }),
      discoverLegacyPorts: async () => ({ selectedPort: null, candidates: [], conflict: null }),
      writeConfig: async () => undefined,
      deployExtension: async () => '/tmp/extension',
      writeUsage: async () => '/tmp/USAGE.md',
      selectAgents,
      installSkills,
      cleanupLegacy: async () => ({
        ok: true, changedPaths: [], removedGenericFile: false, claudeCliRemoved: false,
      }),
      installCompletion: async () => [],
      startDaemon: async () => ({
        ok: true, command: 'start', action: 'started', port: 17007, pid: 42, version: '1.8.0',
      }),
      isTTY: false,
    };

    // When
    await runInit({ allAgents: false }, dependencies);

    // Then
    expect(selectAgents).not.toHaveBeenCalled();
    expect(installSkills).toHaveBeenCalledWith([
      'claude', 'cursor', 'windsurf', 'opencode', 'codex', 'agents',
    ]);
  });
});
