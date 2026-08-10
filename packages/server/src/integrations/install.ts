import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { buildPointedSkillContent } from '../skills/pointed';
import { AGENT_SKILL_TARGETS, type AgentName } from './agents';

export type SkillInstallOptions = {
  readonly homeDirectory?: string;
  readonly agents?: readonly AgentName[];
};

export type InstalledSkillFile = {
  readonly agent: AgentName;
  readonly path: string;
  readonly status: 'installed';
};

export type SkillInstallResult = {
  readonly ok: true;
  readonly files: readonly InstalledSkillFile[];
};

export async function installPointedSkills(
  options: SkillInstallOptions = {},
): Promise<SkillInstallResult> {
  const homeDirectory = options.homeDirectory ?? os.homedir();
  const content = buildPointedSkillContent();
  const selected = options.agents === undefined
    ? AGENT_SKILL_TARGETS
    : AGENT_SKILL_TARGETS.filter((target) => options.agents?.includes(target.agent));
  const files = await Promise.all(selected.map(async (target) => {
    const filePath = path.join(homeDirectory, ...target.skillPath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, 'utf8');
    return { agent: target.agent, path: filePath, status: 'installed' } as const;
  }));
  return { ok: true, files };
}
