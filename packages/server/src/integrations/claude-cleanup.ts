import { execFile } from 'child_process';

export type CommandExecutor = (
  command: string,
  args: readonly string[],
) => Promise<void>;

export const executeCommand: CommandExecutor = (command, args) => new Promise((resolve, reject) => {
  execFile(command, [...args], (error) => {
    if (error === null) resolve();
    else reject(error);
  });
});

export function createClaudeLegacyRemover(execute: CommandExecutor): () => Promise<boolean> {
  return async () => {
    await execute('claude', ['mcp', 'remove', 'dom-pointer', '-s', 'user']);
    return true;
  };
}
