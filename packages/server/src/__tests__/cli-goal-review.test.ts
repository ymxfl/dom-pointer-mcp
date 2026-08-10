import type { CliDependencies } from '../cli-program';
import { runCli } from '../cli-program';

function dependencies(output: string[], language: 'zh' | 'en' = 'en'): CliDependencies {
  return {
    readLanguage: async () => language,
    writeLanguage: async () => undefined,
    writeOutput: (text) => { output.push(text); },
    runInit: async () => ({
      ok: true,
      command: 'init',
      steps: [],
      portDiscovery: { selectedPort: null, candidates: [], conflict: null },
      warnings: [],
    }),
    runAgentsInit: async () => ({ ok: true, usagePath: '/tmp/USAGE.md', agents: [] }),
    runDaemon: async () => ({
      ok: true,
      command: 'status',
      running: false,
      port: 17007,
      pid: null,
      version: null,
      extensionConnected: null,
      uptime: null,
    }),
    runBrowser: async () => ({ exitCode: 0, json: false, output: { ok: true, result: {} } }),
    runPointed: async () => ({ ok: true, selection: null }),
    installPointed: async () => ({ ok: true, files: [] }),
  };
}

describe('goal review CLI routing', () => {
  it('renders browser help for the short help flag', async () => {
    // Given
    const output: string[] = [];
    const base = dependencies(output);
    const runBrowser = jest.fn(base.runBrowser);

    // When
    const exitCode = await runCli(['browser', '-h'], { ...base, runBrowser });

    // Then
    expect(exitCode).toBe(0);
    expect(output[0]).toContain('Usage:');
    expect(runBrowser).not.toHaveBeenCalled();
  });

  it.each([
    ['--uninstall'],
    ['claude'],
    ['--scope', 'user'],
    ['--global'],
    ['--no-slash'],
    ['--all'],
  ])('rejects legacy config arguments %j without running init', async (...legacyArgs) => {
    // Given
    const output: string[] = [];
    const base = dependencies(output);
    const runInit = jest.fn(base.runInit);

    // When
    const exitCode = await runCli(['config', ...legacyArgs], { ...base, runInit });

    // Then
    expect(exitCode).toBe(2);
    expect(runInit).not.toHaveBeenCalled();
  });

  it('rejects legacy config arguments before persisting a supplied language', async () => {
    // Given
    const output: string[] = [];
    const base = dependencies(output);
    const writeLanguage = jest.fn(base.writeLanguage);
    const runInit = jest.fn(base.runInit);

    // When
    const exitCode = await runCli(['--lang', 'zh', 'config', '--uninstall'], {
      ...base, writeLanguage, runInit,
    });

    // Then
    expect(exitCode).toBe(2);
    expect(writeLanguage).not.toHaveBeenCalled();
    expect(runInit).not.toHaveBeenCalled();
  });

  it.each([
    ['config'],
    ['config', '--json'],
    ['--lang', 'zh', 'config'],
  ])('maps only safe bare config form %j to init', async (...argv) => {
    // Given
    const output: string[] = [];
    const base = dependencies(output);
    const runInit = jest.fn(base.runInit);

    // When
    const exitCode = await runCli(argv, { ...base, runInit });

    // Then
    expect(exitCode).toBe(0);
    expect(runInit).toHaveBeenCalledTimes(1);
  });

  it('returns structured daemon JSON failures with exit 3', async () => {
    // Given
    const output: string[] = [];
    const base = dependencies(output);
    const failure = Object.assign(new Error('spawn failed'), {
      port: 17007,
      logPath: '/tmp/daemon.log',
    });

    // When
    const exitCode = await runCli(['daemon', 'start', '--json'], {
      ...base,
      runDaemon: async () => { throw failure; },
    });

    // Then
    expect(exitCode).toBe(3);
    expect(JSON.parse(output[0] ?? '')).toEqual({
      ok: false,
      errorType: 'daemon',
      message: 'Daemon command failed',
      detail: 'spawn failed',
      port: 17007,
      logPath: '/tmp/daemon.log',
    });
  });

  it('renders localized daemon guidance with port and log path', async () => {
    // Given
    const output: string[] = [];
    const base = dependencies(output, 'zh');
    const failure = Object.assign(new Error('spawn failed'), {
      port: 17007,
      logPath: '/tmp/daemon.log',
    });

    // When
    const exitCode = await runCli(['status'], {
      ...base,
      runDaemon: async () => { throw failure; },
    });

    // Then
    expect(exitCode).toBe(3);
    expect(output[0]).toMatch(/守护进程命令失败.*17007.*daemon\.log/u);
  });

  it('renders browser help without invoking browser execution', async () => {
    // Given
    const output: string[] = [];
    const base = dependencies(output);
    const runBrowser = jest.fn(base.runBrowser);

    // When
    const rootHelp = await runCli(['browser', '--help'], { ...base, runBrowser });
    const actionHelp = await runCli(['browser', 'navigate', '--help'], { ...base, runBrowser });

    // Then
    expect(rootHelp).toBe(0);
    expect(actionHelp).toBe(0);
    expect(runBrowser).not.toHaveBeenCalled();
    expect(output[1]).toContain('browser navigate <url>');
  });
});
