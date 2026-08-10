/**
 * Agent-facing install prompt for DOM Pointer.
 * Copied from the extension popup and pasted into any coding agent.
 * @author zgx
 */

export const CHROME_WEB_STORE_URL = 'https://chromewebstore.google.com/detail/dom-pointer-mcp/jfhgaembhafbffidedhpkmnaajdfeiok';

export const CHROME_GITHUB_ZIP_URL = 'https://github.com/ymxfl/dom-pointer-mcp/releases/latest/download/dom-pointer-mcp-chrome-extension.zip';

export const SUPPORTED_TOOLS = [
  'claude',
  'cursor',
  'windsurf',
  'codex',
  'opencode',
  'agents',
] as const;

export const INSTALL_COMMAND = 'dom-pointer init --all';

/**
 * Build the universal install prompt for the current UI locale.
 * @author zgx
 */
export function buildInstallPrompt(locale: 'zh' | 'en' = 'zh'): string {
  const tools = SUPPORTED_TOOLS.join(' | ');

  if (locale === 'en') {
    return [
      'Install DOM Pointer now (open source: https://github.com/ymxfl/dom-pointer-mcp).',
      '',
      '1. npm install -g @dom-pointer-mcp/server@latest --registry=https://registry.npmjs.org/',
      `2. Run: ${INSTALL_COMMAND}`,
      `   This installs the pointed Skill for: ${tools}`,
      '',
      'After install, remind me to restart this AI tool. Do not change business code.',
      '',
      'Load the extension deployed at ~/.dom-pointer/extension, or install it from:',
      `- Chrome Web Store: ${CHROME_WEB_STORE_URL}`,
      `- GitHub zip: ${CHROME_GITHUB_ZIP_URL}`,
    ].join('\n');
  }

  return [
    '请直接安装 DOM Pointer（开源：https://github.com/ymxfl/dom-pointer-mcp）。',
    '',
    '1. npm install -g @dom-pointer-mcp/server@latest --registry=https://registry.npmjs.org/',
    `2. 执行：${INSTALL_COMMAND}`,
    `   该命令会为以下工具安装 pointed Skill：${tools}`,
    '',
    '装完提醒我重启当前 AI 工具。不要改业务代码。',
    '',
    '加载 ~/.dom-pointer/extension 中已部署的扩展，或从以下位置安装：',
    `- 应用商店：${CHROME_WEB_STORE_URL}`,
    `- GitHub：${CHROME_GITHUB_ZIP_URL}`,
  ].join('\n');
}
