import { BROWSER_ACTIONS } from '@dom-pointer-mcp/shared/types';
import { renderBrowserExecution, type BrowserExecution } from './browser';
import { renderBrowserHelp } from './browser/browser-help';
import { generateCompletion } from './completion';
import { renderDaemonResult, type DaemonCommandResult } from './daemon-commands';
import { renderInit, type InitOptions, type InitResult } from './init-command';
import { renderPointedResult, type PointedCommandResult } from './pointed';
import type { AgentsInitResult } from './agents-command';
import { renderAgentsInit } from './agents-command';
import type { AgentName } from './integrations/agents';
import type { SkillInstallResult } from './integrations/install';
import type { Language } from './runtime/config-store';
import serverVersion from './version';
import { normalizeDaemonFailure, renderDaemonFailure } from './cli-daemon-error';
import {
  invalidLanguageMessage,
  migrationMessage,
  pointedInstallMessage,
  publicHelp,
  usageMessage,
} from './cli-messages';
import { parseStrictCliInvocation } from './cli-arguments';

type DaemonAction = 'start' | 'status' | 'stop' | 'restart' | 'logs';
type PointedAction = 'execute' | 'get' | 'list' | 'use' | 'clear';

export type CliDependencies = {
  readonly readLanguage: () => Promise<Language>;
  readonly writeLanguage: (language: Language) => Promise<void>;
  readonly writeOutput: (text: string) => void;
  readonly runInit: (options: InitOptions) => Promise<InitResult>;
  readonly runAgentsInit: () => Promise<AgentsInitResult>;
  readonly runDaemon: (action: DaemonAction, lineCount: number) => Promise<DaemonCommandResult>;
  readonly runBrowser: (argv: readonly string[]) => Promise<BrowserExecution>;
  readonly runPointed: (
    action: PointedAction,
    args: readonly string[],
  ) => Promise<PointedCommandResult>;
  readonly installPointed: (agents?: readonly AgentName[]) => Promise<SkillInstallResult>;
};

type ParsedGlobal =
  | { readonly ok: true; readonly language?: Language; readonly argv: readonly string[] }
  | { readonly ok: false };

function parseGlobal(argv: readonly string[]): ParsedGlobal {
  const remaining: string[] = [];
  let language: Language | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--lang') {
      const value = argv[index + 1];
      if (value !== 'zh' && value !== 'en') return { ok: false };
      language = value;
      index += 1;
    } else if (argument?.startsWith('--lang=')) {
      const value = argument.slice('--lang='.length);
      if (value !== 'zh' && value !== 'en') return { ok: false };
      language = value;
    } else if (argument !== undefined) remaining.push(argument);
  }
  return language === undefined
    ? { ok: true, argv: remaining }
    : { ok: true, language, argv: remaining };
}

function outputValue(value: unknown, json: boolean, human: string): string {
  return json ? JSON.stringify(value) : human;
}

export async function runCli(
  rawArgv: readonly string[],
  dependencies: CliDependencies,
): Promise<0 | 1 | 2 | 3> {
  const parsed = parseGlobal(rawArgv);
  if (!parsed.ok) {
    dependencies.writeOutput(invalidLanguageMessage(await dependencies.readLanguage()));
    return 2;
  }
  const language = parsed.language ?? await dependencies.readLanguage();
  const [domain = 'help', ...argv] = parsed.argv;
  const strictInvocation = parseStrictCliInvocation(domain, argv);
  if (strictInvocation === null) {
    const usageDomain = domain === 'start' || domain === 'status' ? 'daemon' : domain;
    dependencies.writeOutput(usageMessage(usageDomain, language));
    return 2;
  }
  const json = strictInvocation?.json ?? argv.includes('--json');
  if (parsed.language !== undefined) await dependencies.writeLanguage(parsed.language);
  const executeDaemon = async (action: DaemonAction, lineCount: number): Promise<0 | 3> => {
    try {
      const result = await dependencies.runDaemon(action, lineCount);
      dependencies.writeOutput(outputValue(result, json, renderDaemonResult(result, language)));
      return 0;
    } catch (error) {
      const failure = normalizeDaemonFailure(error);
      dependencies.writeOutput(outputValue(failure, json, renderDaemonFailure(failure, language)));
      return 3;
    }
  };
  if (domain === '--help' || domain === '-h' || domain === 'help') {
    dependencies.writeOutput(publicHelp(language));
    return 0;
  }
  if (domain === '--version' || domain === '-V' || domain === 'version') {
    dependencies.writeOutput(serverVersion);
    return 0;
  }
  if (domain === 'remove' || domain === 'doctor' || domain === 'update') {
    dependencies.writeOutput(migrationMessage(language));
    return 1;
  }
  if (domain === 'config') {
    if (strictInvocation?.domain !== 'config') return 2;
    const result = await dependencies.runInit({ language: parsed.language, allAgents: false });
    dependencies.writeOutput(outputValue(result, json, renderInit(result, language)));
    return 0;
  }
  if (domain === 'init') {
    if (strictInvocation?.domain !== 'init') return 2;
    const result = await dependencies.runInit({
      language: parsed.language,
      allAgents: strictInvocation.allAgents,
    });
    dependencies.writeOutput(outputValue(result, json, renderInit(result, language)));
    return 0;
  }
  if (domain === 'agents' && strictInvocation?.domain === 'agents') {
    const result = await dependencies.runAgentsInit();
    dependencies.writeOutput(outputValue(result, json, renderAgentsInit(result, language)));
    return 0;
  }
  if (domain === 'agents') {
    dependencies.writeOutput(usageMessage(domain, language));
    return 2;
  }
  if ((domain === 'start' || domain === 'status') && strictInvocation?.domain === 'daemon') {
    return executeDaemon(strictInvocation.action, strictInvocation.lineCount);
  }
  if (domain === 'daemon') {
    if (strictInvocation?.domain !== 'daemon') return 2;
    return executeDaemon(strictInvocation.action, strictInvocation.lineCount);
  }
  if (domain === 'browser') {
    const action = argv.find((argument) => !argument.startsWith('-'));
    const browserHelp = argv.includes('--help') || argv.includes('-h');
    const browserAction = BROWSER_ACTIONS.find((candidate) => candidate === action);
    if (browserHelp && (action === undefined || browserAction !== undefined)) {
      dependencies.writeOutput(renderBrowserHelp(language, browserAction));
      return 0;
    }
    if (action === undefined || browserAction === undefined) {
      dependencies.writeOutput(usageMessage(domain, language));
      return 2;
    }
    const execution = await dependencies.runBrowser(argv);
    dependencies.writeOutput(renderBrowserExecution(execution, language));
    return execution.exitCode;
  }
  if (domain === 'pointed') {
    if (strictInvocation?.domain !== 'pointed') return 2;
    const { action, args } = strictInvocation;
    if (action === 'install') {
      const result = await dependencies.installPointed();
      dependencies.writeOutput(outputValue(
        result,
        json,
        pointedInstallMessage(result.files.length, language),
      ));
      return 0;
    }
    const result = await dependencies.runPointed(action, args);
    dependencies.writeOutput(outputValue(result, json, renderPointedResult(result, language)));
    return 0;
  }
  if (domain === 'completion') {
    if (strictInvocation?.domain !== 'completion') return 2;
    dependencies.writeOutput(generateCompletion(strictInvocation.shell));
    return 0;
  }
  dependencies.writeOutput(language === 'zh' ? `未知命令：${domain}` : `Unknown command: ${domain}`);
  return 2;
}
