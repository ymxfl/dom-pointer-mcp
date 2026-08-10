import os from 'os';
import path from 'path';
import { checkbox } from '@inquirer/prompts';
import { initializeAgents, writeAgentUsage } from './agents-command';
import { createBrowserBridge, executeBrowserArgv } from './browser';
import { installCompletions } from './completion';
import { createDaemonCommands } from './daemon-commands';
import { runInit } from './init-command';
import { readLanguage, writeLanguage } from './i18n/language';
import { AGENT_SKILL_TARGETS, type AgentName } from './integrations/agents';
import {
  deployBundledExtension,
  resolveBundledExtensionSource,
} from './integrations/extension';
import { installPointedSkills } from './integrations/install';
import { cleanupLegacyDomPointerMcp } from './integrations/legacy-cleanup';
import { discoverLegacyMcpPorts } from './integrations/legacy-port';
import {
  createClaudeLegacyRemover,
  executeCommand,
  type CommandExecutor,
} from './integrations/claude-cleanup';
import { createPointedCommands } from './pointed';
import { readRuntimeConfig, writeRuntimeConfig } from './runtime/config-store';
import { migrateLegacyHome } from './runtime/legacy-migration';
import { createRuntimePaths } from './runtime/paths';
import { getDaemonLifecycle } from './services/daemon-lifecycle';
import SharedStateService from './services/shared-state-service';
import type { CliDependencies } from './cli-program';

export type DefaultCliDependencyOptions = {
  readonly homeDirectory?: string;
  readonly entryPath?: string;
  readonly commandExecutor?: CommandExecutor;
  readonly isTTY?: boolean;
};

export function resolveServerDirectory(entryPath: string): string {
  const entryDirectory = path.dirname(entryPath);
  const directoryName = path.basename(entryDirectory);
  return directoryName === 'dist' || directoryName === 'src'
    ? path.dirname(entryDirectory)
    : entryDirectory;
}

async function selectAgents(agents: readonly AgentName[]): Promise<readonly AgentName[]> {
  return checkbox<AgentName>({
    message: 'Select agents / 选择 Agent',
    choices: agents.map((agent) => ({ name: agent, value: agent, checked: true })),
  });
}

export function createDefaultCliDependencies(
  options: DefaultCliDependencyOptions = {},
): CliDependencies {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const entryPath = options.entryPath ?? process.argv[1] ?? process.cwd();
  const commandExecutor = options.commandExecutor ?? executeCommand;
  const runtimePaths = createRuntimePaths(homeDirectory);
  const daemon = createDaemonCommands();
  const pointed = createPointedCommands(new SharedStateService());
  const browser = createBrowserBridge({
    ensureDaemon: async () => { await getDaemonLifecycle().start(); },
  });
  return {
    readLanguage: () => readLanguage(runtimePaths),
    writeLanguage: (language) => writeLanguage(language, runtimePaths),
    writeOutput: (text) => { process.stdout.write(`${text}\n`); },
    runInit: (initOptions) => runInit(initOptions, {
      migrate: () => migrateLegacyHome(runtimePaths),
      readConfig: () => readRuntimeConfig(runtimePaths),
      discoverLegacyPorts: () => discoverLegacyMcpPorts(homeDirectory),
      writeConfig: (config) => writeRuntimeConfig(config, runtimePaths),
      deployExtension: async () => deployBundledExtension({
        sourceDirectory: await resolveBundledExtensionSource(resolveServerDirectory(entryPath)),
        homeDirectory,
      }),
      writeUsage: () => writeAgentUsage(homeDirectory),
      selectAgents,
      installSkills: (agents) => installPointedSkills({ homeDirectory, agents }),
      cleanupLegacy: () => cleanupLegacyDomPointerMcp({
        homeDirectory,
        removeClaudeMcp: createClaudeLegacyRemover(commandExecutor),
      }),
      installCompletion: () => installCompletions({ homeDirectory }),
      startDaemon: () => daemon.start(),
      isTTY: options.isTTY ?? process.stdin.isTTY === true,
    }),
    runAgentsInit: () => initializeAgents(homeDirectory),
    runDaemon: (action, lineCount) => (action === 'logs' ? daemon.logs(lineCount) : daemon[action]()),
    runBrowser: (argv) => executeBrowserArgv(argv, { sender: browser }),
    runPointed: (action, args) => {
      switch (action) {
        case 'execute': return pointed.execute(args[0], args[1]);
        case 'get': return pointed.get(args[0], args[1]);
        case 'list': return pointed.list();
        case 'use': return pointed.use(args[0] ?? '', args[1], args[2]);
        case 'clear': return pointed.clear(args[0]);
        default: throw new Error(`Unsupported pointed action: ${action}`);
      }
    },
    installPointed: (agents) => installPointedSkills({ homeDirectory, agents }),
  };
}

export const ALL_AGENT_NAMES = AGENT_SKILL_TARGETS.map((target) => target.agent);
