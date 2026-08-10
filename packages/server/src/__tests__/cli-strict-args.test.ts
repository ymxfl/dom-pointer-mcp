import type { CliDependencies } from '../cli-program';
import { runCli } from '../cli-program';
import type { InitResult } from '../init-command';
import type { AgentsInitResult } from '../agents-command';
import type { DaemonCommandResult } from '../daemon-commands';
import type { PointedCommandResult } from '../pointed';
import type { SkillInstallResult } from '../integrations/install';

function fixture(output: string[]) {
  const runInit = jest.fn(async (): Promise<InitResult> => ({
    ok: true,
    command: 'init',
    steps: [],
    portDiscovery: { selectedPort: null, candidates: [], conflict: null },
    warnings: [],
  }));
  const runAgentsInit = jest.fn(async (): Promise<AgentsInitResult> => ({
    ok: true, usagePath: '/tmp/USAGE.md', agents: [],
  }));
  const runDaemon = jest.fn(async (): Promise<DaemonCommandResult> => ({
    ok: true, command: 'logs', logPath: '/tmp/daemon.log', lines: [],
  }));
  const runPointed = jest.fn(async (): Promise<PointedCommandResult> => ({
    ok: true, selection: null,
  }));
  const installPointed = jest.fn(async (): Promise<SkillInstallResult> => ({
    ok: true, files: [],
  }));
  const dependencies: CliDependencies = {
    readLanguage: async () => 'en',
    writeLanguage: async () => undefined,
    writeOutput: (text) => { output.push(text); },
    runInit,
    runAgentsInit,
    runDaemon,
    runBrowser: async () => ({ exitCode: 0, json: false, output: { ok: true, result: {} } }),
    runPointed,
    installPointed,
  };
  return {
    dependencies,
    sideEffects: [runInit, runAgentsInit, runDaemon, runPointed, installPointed],
    runDaemon,
  };
}

describe('strict top-level arguments', () => {
  it.each([
    ['agents', 'init', 'extra'],
    ['agents', 'init', '--unknown'],
    ['daemon', 'status', 'extra'],
    ['daemon', 'status', '--unknown'],
    ['completion', 'zsh', 'extra'],
    ['completion', 'zsh', '--unknown'],
    ['init', 'extra'],
    ['init', '--unknown'],
    ['pointed', 'list', 'extra'],
    ['pointed', 'list', '--unknown'],
    ['pointed', 'execute', 'visible', '1', 'extra'],
    ['pointed', 'use'],
    ['pointed', 'use', 'id', 'visible', '1', 'extra'],
    ['pointed', 'clear', 'one', 'two'],
    ['pointed', 'install', 'extra'],
  ])('rejects extra or unknown input %j before side effects', async (...argv) => {
    // Given
    const output: string[] = [];
    const { dependencies, sideEffects } = fixture(output);

    // When
    const exitCode = await runCli(argv, dependencies);

    // Then
    expect(exitCode).toBe(2);
    expect(output[0]).toContain('Usage:');
    sideEffects.forEach((effect) => { expect(effect).not.toHaveBeenCalled(); });
  });

  it.each([
    ['daemon', 'logs', '--lines'],
    ['daemon', 'logs', '--lines', '0'],
    ['daemon', 'logs', '--lines', '1.5'],
    ['daemon', 'logs', '--lines', '1001'],
    ['daemon', 'logs', '--lines', 'NaN'],
  ])('rejects invalid log line input %j', async (...argv) => {
    // Given
    const output: string[] = [];
    const { dependencies, runDaemon } = fixture(output);

    // When
    const exitCode = await runCli(argv, dependencies);

    // Then
    expect(exitCode).toBe(2);
    expect(runDaemon).not.toHaveBeenCalled();
  });

  it('accepts the bounded maximum log line count', async () => {
    // Given
    const output: string[] = [];
    const { dependencies, runDaemon } = fixture(output);

    // When
    const exitCode = await runCli(['daemon', 'logs', '--lines', '1000'], dependencies);

    // Then
    expect(exitCode).toBe(0);
    expect(runDaemon).toHaveBeenCalledWith('logs', 1000);
  });
});
