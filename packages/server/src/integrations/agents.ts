export const AGENT_SKILL_TARGETS = [
  { agent: 'claude', skillPath: ['.claude', 'skills', 'pointed', 'SKILL.md'] },
  { agent: 'cursor', skillPath: ['.cursor', 'skills', 'pointed', 'SKILL.md'] },
  { agent: 'windsurf', skillPath: ['.codeium', 'windsurf', 'skills', 'pointed', 'SKILL.md'] },
  { agent: 'opencode', skillPath: ['.config', 'opencode', 'skills', 'pointed', 'SKILL.md'] },
  { agent: 'codex', skillPath: ['.codex', 'skills', 'pointed', 'SKILL.md'] },
  { agent: 'agents', skillPath: ['.agents', 'skills', 'pointed', 'SKILL.md'] },
] as const;

export type AgentSkillTarget = (typeof AGENT_SKILL_TARGETS)[number];
export type AgentName = AgentSkillTarget['agent'];
