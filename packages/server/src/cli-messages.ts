import type { Language } from './runtime/config-store';

const HELP_COMMANDS = `  init          Initialize DOM Pointer
  browser       Run browser automation
  agents init   Write agent integration guide
  daemon        Manage daemon lifecycle
  pointed       Read or manage pointed selections
  completion    Print bash or zsh completion
  help          Show help
  version       Show version`;

export function publicHelp(language: Language): string {
  if (language === 'en') {
    return `DOM Pointer

Usage: dom-pointer [--lang zh|en] <command>

Commands:
${HELP_COMMANDS}
`;
  }
  return `DOM Pointer

用法：dom-pointer [--lang zh|en] <命令>

命令：
  init          初始化 DOM Pointer
  browser       执行浏览器自动化
  agents init   写入 Agent 集成指南
  daemon        管理守护进程
  pointed       读取或管理圈选记录
  completion    输出 bash 或 zsh 补全脚本
  help          显示帮助
  version       显示版本
`;
}

export function invalidLanguageMessage(language: Language): string {
  return language === 'zh' ? '无效的 --lang，请使用 zh 或 en。' : 'Invalid --lang. Use zh or en.';
}

export function usageMessage(domain: string, language: Language): string {
  const usage: Readonly<Record<string, string>> = {
    init: 'init [--all] [--json]',
    config: 'config [--json]',
    agents: 'agents init',
    browser: 'browser <action> [options]',
    daemon: 'daemon <start|status|stop|restart|logs>',
    pointed: 'pointed <execute|get|list|use|clear|install>',
    completion: 'completion <bash|zsh>',
  };
  const command = usage[domain] ?? '<command>';
  return language === 'zh' ? `用法：dom-pointer ${command}` : `Usage: dom-pointer ${command}`;
}

export function pointedInstallMessage(count: number, language: Language): string {
  return language === 'zh' ? `已安装 ${count} 个 pointed Skill` : `Installed ${count} pointed Skills`;
}

export function migrationMessage(language: Language): string {
  return language === 'zh'
    ? '该旧命令已移除，请迁移到 init、daemon、pointed 或 browser。'
    : 'This legacy command was removed; migrate to init, daemon, pointed, or browser.';
}
