import fs from 'fs/promises';
import path from 'path';
import type { AgentName } from './integrations/agents';
import { AGENT_SKILL_TARGETS } from './integrations/agents';

const USAGE_CONTENT = `# DOM Pointer Agent Usage / Agent 使用指南

## 中文

在浏览器中圈选元素后运行 \`dom-pointer pointed execute --json\`。使用
\`dom-pointer pointed get --json\` 只读预览，使用 \`dom-pointer browser --help\`
查看浏览器自动化命令。

运行 \`dom-pointer pointed install\` 可为支持的 Agent 安装 pointed Skill。

- OpenCode：Skill 位于 \`~/.config/opencode/skills/pointed/SKILL.md\`，触发 pointed Skill。
- Claude Code：Skill 位于 \`~/.claude/skills/pointed/SKILL.md\`，输入 \`/pointed\`。
- Codex：Skill 位于 \`~/.codex/skills/pointed/SKILL.md\`，触发 pointed Skill。

这些集成直接调用 DOM Pointer CLI，不注册或启动 MCP 服务。

## English

After pointing at browser elements, run \`dom-pointer pointed execute --json\`.
Use \`dom-pointer pointed get --json\` for a read-only preview and
\`dom-pointer browser --help\` for browser automation commands.

Run \`dom-pointer pointed install\` to install the pointed Skill for supported agents.

- OpenCode: the Skill lives at \`~/.config/opencode/skills/pointed/SKILL.md\`; invoke pointed.
- Claude Code: the Skill lives at \`~/.claude/skills/pointed/SKILL.md\`; enter \`/pointed\`.
- Codex: the Skill lives at \`~/.codex/skills/pointed/SKILL.md\`; invoke pointed.

These integrations call the DOM Pointer CLI directly without registering or starting MCP.
`;

export async function writeAgentUsage(homeDirectory: string): Promise<string> {
  const usagePath = path.join(homeDirectory, '.dom-pointer', 'USAGE.md');
  await fs.mkdir(path.dirname(usagePath), { recursive: true, mode: 0o700 });
  await fs.writeFile(usagePath, USAGE_CONTENT, { encoding: 'utf8', mode: 0o600 });
  return usagePath;
}

export type AgentsInitResult = {
  readonly ok: true;
  readonly usagePath: string;
  readonly agents: readonly AgentName[];
};

export async function initializeAgents(homeDirectory: string): Promise<AgentsInitResult> {
  return {
    ok: true,
    usagePath: await writeAgentUsage(homeDirectory),
    agents: AGENT_SKILL_TARGETS.map((target) => target.agent),
  };
}

export function renderAgentsInit(result: AgentsInitResult, language: 'zh' | 'en'): string {
  const agents = result.agents.join(', ');
  return language === 'zh'
    ? `已写入 ${result.usagePath}。运行 pointed install 可安装 Skill：${agents}`
    : `Wrote ${result.usagePath}. Run pointed install to install Skills: ${agents}`;
}
