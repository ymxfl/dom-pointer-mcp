import { runCli, type CliDependencies } from '../cli-program';
import type { Language } from '../runtime/config-store';
import type { DaemonCommandResult } from '../daemon-commands';

function daemonResult(action: 'start' | 'status' | 'stop' | 'restart' | 'logs'): DaemonCommandResult {
  switch (action) {
    case 'start':
    case 'restart':
      return {
        ok: true,
        command: action,
        action: 'started',
        port: 17007,
        pid: 42,
        version: '1.8.0',
      };
    case 'status':
      return {
        ok: true,
        command: 'status',
        running: false,
        port: 17007,
        pid: null,
        version: null,
        extensionConnected: null,
        uptime: null,
      };
    case 'stop':
      return {
        ok: true,
        command: 'stop',
        action: 'already-stopped',
        port: 17007,
        pid: null,
      };
    case 'logs':
      return {
        ok: true,
        command: 'logs',
        logPath: '/tmp/daemon.log',
        lines: [],
      };
    default:
      throw new Error(`Unexpected action: ${action}`);
  }
}

function createDependencies(output: string[]): CliDependencies {
  let language: Language = 'zh';
  return {
    readLanguage: async () => language,
    writeLanguage: async (next) => { language = next; },
    writeOutput: (text) => { output.push(text); },
    runInit: async () => ({
      ok: true,
      command: 'init',
      steps: [],
      portDiscovery: { selectedPort: null, candidates: [], conflict: null },
      warnings: [],
    }),
    runAgentsInit: async () => ({ ok: true, usagePath: '/tmp/USAGE.md', agents: [] }),
    runDaemon: async (action) => daemonResult(action),
    runBrowser: async () => ({ exitCode: 0, json: false, output: { ok: true, result: {} } }),
    runPointed: async () => ({ ok: true, selection: null, message: 'selection-unavailable' }),
    installPointed: async () => ({ ok: true, files: [] }),
  };
}

describe('approved CLI router', () => {
  it('lists only approved public domains in help', async () => {
    // Given
    const output: string[] = [];

    // When
    const exitCode = await runCli(['--help'], createDependencies(output));

    // Then
    expect(exitCode).toBe(0);
    expect(output.join('\n')).toContain('init');
    expect(output.join('\n')).toContain('browser');
    expect(output.join('\n')).toContain('agents');
    expect(output.join('\n')).toContain('daemon');
    expect(output.join('\n')).toContain('pointed');
    expect(output.join('\n')).toContain('completion');
    expect(output.join('\n')).toContain('help');
    expect(output.join('\n')).toContain('version');
    expect(output.join('\n')).not.toMatch(/\b(?:config|doctor|update|remove)\b/u);
  });

  it.each([
    ['zh', /命令/u],
    ['en', /Commands/u],
  ] as const)('renders public help in %s', async (language, marker) => {
    // Given
    const output: string[] = [];
    const dependencies = createDependencies(output);
    await dependencies.writeLanguage(language);

    // When
    await runCli(['--help'], dependencies);

    // Then
    expect(output.join('\n')).toMatch(marker);
  });

  it.each([
    ['--lang', 'en', 'daemon', 'status'],
    ['daemon', 'status', '--lang', 'en'],
  ])('persists a valid global language at any argv position', async (...argv) => {
    // Given
    const output: string[] = [];
    const dependencies = createDependencies(output);

    // When
    const exitCode = await runCli(argv, dependencies);

    // Then
    expect(exitCode).toBe(0);
    await expect(dependencies.readLanguage()).resolves.toBe('en');
  });

  it.each([
    ['zh', true],
    ['en', false],
  ] as const)('returns localized usage error for invalid language in %s', async (
    language,
    expectsCjk,
  ) => {
    // Given
    const output: string[] = [];
    const dependencies = createDependencies(output);
    await dependencies.writeLanguage(language);

    // When
    const exitCode = await runCli(['pointed', 'get', '--lang', 'fr'], dependencies);

    // Then
    expect(exitCode).toBe(2);
    expect(/[\u4e00-\u9fff]/u.test(output.join('\n'))).toBe(expectsCjk);
  });

  it('renders invalid usage and pointed install in the persisted language', async () => {
    // Given
    const output: string[] = [];
    const dependencies = createDependencies(output);
    await dependencies.writeLanguage('zh');

    // When
    const invalidExit = await runCli(['daemon', 'unknown'], dependencies);
    const installExit = await runCli(['pointed', 'install'], dependencies);

    // Then
    expect(invalidExit).toBe(2);
    expect(installExit).toBe(0);
    expect(output).toHaveLength(2);
    expect(output.every((line) => /[\u4e00-\u9fff]/u.test(line))).toBe(true);
  });

  it('renders browser usage in English without delegating an invalid action', async () => {
    // Given
    const output: string[] = [];
    const dependencies = createDependencies(output);
    await dependencies.writeLanguage('en');
    const runBrowser = jest.fn(dependencies.runBrowser);

    // When
    const exitCode = await runCli(['browser', 'unknown'], { ...dependencies, runBrowser });

    // Then
    expect(exitCode).toBe(2);
    expect(output.join('\n')).toContain('Usage:');
    expect(runBrowser).not.toHaveBeenCalled();
  });

  it.each(['start', 'status'] as const)('supports JSON on hidden %s alias', async (alias) => {
    // Given
    const output: string[] = [];

    // When
    const exitCode = await runCli([alias, '--json'], createDependencies(output));

    // Then
    expect(exitCode).toBe(0);
    expect(JSON.parse(output[0] ?? '')).toMatchObject({ ok: true, command: alias });
  });

  it.each([
    [['start'], 'start'],
    [['status'], 'status'],
  ] as const)('routes hidden daemon aliases', async (argv, expectedAction) => {
    // Given
    const output: string[] = [];
    const dependencies = createDependencies(output);
    const runDaemon = jest.fn(dependencies.runDaemon);

    // When
    const exitCode = await runCli(argv, { ...dependencies, runDaemon });

    // Then
    expect(exitCode).toBe(0);
    expect(runDaemon).toHaveBeenCalledWith(expectedAction, 100);
  });

  it.each(['remove', 'doctor', 'update'])('rejects legacy %s without launching a service', async (command) => {
    // Given
    const output: string[] = [];
    const dependencies = createDependencies(output);

    // When
    const exitCode = await runCli([command], dependencies);

    // Then
    expect(exitCode).toBe(1);
    expect(output).toHaveLength(1);
  });
});
