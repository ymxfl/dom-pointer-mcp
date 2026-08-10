import fs from 'fs/promises';
import path from 'path';
import { BROWSER_ACTIONS } from '@dom-pointer-mcp/shared/types';

export const publicCompletionCandidates = {
  domains: ['init', 'browser', 'agents', 'daemon', 'pointed', 'completion', 'help', 'version'],
  agents: ['init'],
  daemon: ['start', 'status', 'stop', 'restart', 'logs'],
  browser: BROWSER_ACTIONS,
  pointed: ['execute', 'get', 'list', 'use', 'clear', 'install'],
  completion: ['bash', 'zsh'],
} as const;

export type CompletionShell = (typeof publicCompletionCandidates.completion)[number];

const COMMANDS = publicCompletionCandidates.domains.join(' ');
const BROWSER_COMMANDS = publicCompletionCandidates.browser.join(' ');

export function generateCompletion(shell: CompletionShell): string {
  if (shell === 'bash') {
    return `_dom_pointer_complete() {
  local current previous
  current="\${COMP_WORDS[COMP_CWORD]}"
  previous="\${COMP_WORDS[COMP_CWORD-1]}"
  case "$previous" in
    daemon) COMPREPLY=( $(compgen -W "start status stop restart logs" -- "$current") ) ;;
    browser) COMPREPLY=( $(compgen -W "${BROWSER_COMMANDS}" -- "$current") ) ;;
    agents) COMPREPLY=( $(compgen -W "init" -- "$current") ) ;;
    pointed) COMPREPLY=( $(compgen -W "execute get list use clear install" -- "$current") ) ;;
    completion) COMPREPLY=( $(compgen -W "bash zsh" -- "$current") ) ;;
    *) COMPREPLY=( $(compgen -W "${COMMANDS}" -- "$current") ) ;;
  esac
}
complete -F _dom_pointer_complete dom-pointer dom-pointer-mcp`;
  }
  return `#compdef dom-pointer dom-pointer-mcp
_dom_pointer() {
  local -a commands
  commands=(${COMMANDS})
  if (( CURRENT == 2 )); then _describe 'command' commands; return; fi
  case "$words[2]" in
    daemon) _values 'action' start status stop restart logs ;;
    browser) _values 'action' ${BROWSER_COMMANDS} ;;
    agents) _values 'action' init ;;
    pointed) _values 'action' execute get list use clear install ;;
    completion) _values 'shell' bash zsh ;;
  esac
}
compdef _dom_pointer dom-pointer dom-pointer-mcp`;
}

export type CompletionInstallOptions = {
  readonly homeDirectory: string;
};

const BLOCK_START = '# >>> DOM Pointer completion >>>';
const BLOCK_END = '# <<< DOM Pointer completion <<<';

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && error.code === code;
}

async function updateManagedBlock(filePath: string, script: string): Promise<void> {
  let current = '';
  try {
    current = await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error;
  }
  const blockPattern = new RegExp(`${BLOCK_START}[\\s\\S]*?${BLOCK_END}\\n?`, 'u');
  const withoutBlock = current.replace(blockPattern, '').trimEnd();
  const separator = withoutBlock.length === 0 ? '' : '\n\n';
  await fs.writeFile(filePath, `${withoutBlock}${separator}${BLOCK_START}\n${script}\n${BLOCK_END}\n`, 'utf8');
}

export async function installCompletions(
  options: CompletionInstallOptions,
): Promise<readonly string[]> {
  const targets = [
    { shell: 'bash', filePath: path.join(options.homeDirectory, '.bashrc') },
    { shell: 'zsh', filePath: path.join(options.homeDirectory, '.zshrc') },
  ] as const;
  await Promise.all(targets.map((target) => updateManagedBlock(
    target.filePath,
    generateCompletion(target.shell),
  )));
  return targets.map((target) => target.filePath);
}
