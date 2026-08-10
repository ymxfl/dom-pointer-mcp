import type { Language, RuntimeConfig } from './runtime/config-store';
import type { AgentName } from './integrations/agents';
import { AGENT_SKILL_TARGETS } from './integrations/agents';
import type { SkillInstallResult } from './integrations/install';
import type { LegacyCleanupResult } from './integrations/legacy-cleanup';
import type { DaemonStartResult } from './services/daemon-lifecycle';
import type { LegacyPortDiscovery } from './integrations/legacy-port';
import { DEFAULT_PORT } from './runtime/paths';

export type InitOptions = {
  readonly language?: Language;
  readonly allAgents: boolean;
};

export type InitDependencies = {
  readonly migrate: () => Promise<{ readonly copiedFiles: number }>;
  readonly readConfig: () => Promise<RuntimeConfig>;
  readonly discoverLegacyPorts: () => Promise<LegacyPortDiscovery>;
  readonly writeConfig: (config: RuntimeConfig) => Promise<void>;
  readonly deployExtension: () => Promise<string>;
  readonly writeUsage: () => Promise<string>;
  readonly selectAgents: (agents: readonly AgentName[]) => Promise<readonly AgentName[]>;
  readonly installSkills: (agents: readonly AgentName[]) => Promise<SkillInstallResult>;
  readonly cleanupLegacy: () => Promise<LegacyCleanupResult>;
  readonly installCompletion: () => Promise<readonly string[]>;
  readonly startDaemon: () => Promise<DaemonStartResult>;
  readonly isTTY: boolean;
};

export type InitStep = {
  readonly name: 'migration' | 'portDiscovery' | 'config' | 'extension' | 'usage' | 'agents'
  | 'legacyCleanup' | 'completion' | 'daemon';
  readonly detail: unknown;
};

export type InitResult = {
  readonly ok: true;
  readonly command: 'init';
  readonly steps: readonly InitStep[];
  readonly portDiscovery: LegacyPortDiscovery;
  readonly warnings: readonly InitWarning[];
};

export type InitWarning = {
  readonly code: 'legacy-port-conflict';
  readonly selectedAgent: string;
  readonly selectedPort: number;
};

export async function runInit(
  options: InitOptions,
  dependencies: InitDependencies,
): Promise<InitResult> {
  const steps: InitStep[] = [];
  const migration = await dependencies.migrate();
  steps.push({ name: 'migration', detail: migration });
  const config = await dependencies.readConfig();
  const portDiscovery = await dependencies.discoverLegacyPorts();
  steps.push({ name: 'portDiscovery', detail: portDiscovery });
  const language = options.language ?? config.lang;
  const websocketPort = config.websocketPort === DEFAULT_PORT
    ? portDiscovery.selectedPort ?? DEFAULT_PORT
    : config.websocketPort;
  const resolvedConfig = { lang: language, websocketPort } satisfies RuntimeConfig;
  await dependencies.writeConfig(resolvedConfig);
  steps.push({ name: 'config', detail: resolvedConfig });
  steps.push({ name: 'extension', detail: { path: await dependencies.deployExtension() } });
  steps.push({ name: 'usage', detail: { path: await dependencies.writeUsage() } });
  const allAgents = AGENT_SKILL_TARGETS.map((target) => target.agent);
  const selectedAgents = options.allAgents || !dependencies.isTTY
    ? allAgents
    : await dependencies.selectAgents(allAgents);
  steps.push({ name: 'agents', detail: await dependencies.installSkills(selectedAgents) });
  steps.push({ name: 'legacyCleanup', detail: await dependencies.cleanupLegacy() });
  steps.push({ name: 'completion', detail: await dependencies.installCompletion() });
  steps.push({ name: 'daemon', detail: await dependencies.startDaemon() });
  const warnings: readonly InitWarning[] = portDiscovery.conflict === null
    ? []
    : [{
      code: 'legacy-port-conflict',
      selectedAgent: portDiscovery.conflict.selectedAgent,
      selectedPort: portDiscovery.conflict.selectedPort,
    }];
  return {
    ok: true,
    command: 'init',
    steps,
    portDiscovery,
    warnings,
  };
}

export function renderInit(result: InitResult, language: Language): string {
  const summary = language === 'zh'
    ? `DOM Pointer 初始化完成（${result.steps.length} 个步骤）`
    : `DOM Pointer initialized (${result.steps.length} steps)`;
  const { conflict } = result.portDiscovery;
  if (conflict === null) return summary;
  return language === 'zh'
    ? `${summary}\n警告：检测到旧端口冲突，已按优先级采用 ${conflict.selectedAgent} 的 ${conflict.selectedPort}。`
    : `${summary}\nWarning: conflicting legacy ports; selected ${conflict.selectedPort} from ${conflict.selectedAgent} by precedence.`;
}
