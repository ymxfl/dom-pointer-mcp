export const POINTED_SKILL_LANGUAGES = ['zh', 'en'] as const;
export const POINTED_SKILL_COMMANDS = ['execute', 'get', 'list', 'use', 'clear'] as const;

export function buildPointedSkillContent(): string {
  return `---
name: pointed
description: "获取浏览器中圈选的 DOM 元素并按用户说明执行；fetch pointed DOM elements and follow the user's instructions."
---

# DOM Pointer / DOM 圈选

## 中文

用户触发 \`/pointed\` 后，立即按模式运行对应命令。所有命令都必须保留 \`--json\`，并依据稳定的英文 JSON 字段读取结果。

- 默认执行：运行 \`dom-pointer pointed execute --json\`。有 \`userNote\` 时直接执行；没有时询问用户要如何处理圈选元素。
- 只读预览：运行 \`dom-pointer pointed get --json\`。展示结果后，即使有 \`userNote\` 也必须先确认再修改。
- 列出历史：运行 \`dom-pointer pointed list --json\`。
- 使用历史：运行 \`dom-pointer pointed use <selectionId> --json\`，再按默认执行语义处理。
- 清理历史：运行 \`dom-pointer pointed clear [selectionId] --json\`，省略 ID 时清理全部。

不要调用旧 MCP 工具，不要先浏览工具列表。命令失败时原样说明错误，不要假装已获取选区。

## English

When the user invokes \`/pointed\`, immediately run the command for the selected mode. Keep \`--json\` on every command and consume the stable English JSON keys.

- Execute by default: run \`dom-pointer pointed execute --json\`. Apply \`userNote\` directly when present; otherwise ask what to do with the pointed elements.
- Read-only preview: run \`dom-pointer pointed get --json\`. Show the result and require confirmation before editing, even when \`userNote\` is present.
- List history: run \`dom-pointer pointed list --json\`.
- Use history: run \`dom-pointer pointed use <selectionId> --json\`, then follow execute semantics.
- Clear history: run \`dom-pointer pointed clear [selectionId] --json\`; omit the ID to clear all selections.

Do not call legacy MCP tools or browse the tool list first. If the command fails, report the error faithfully and do not claim that a selection was retrieved.
`;
}
