import fs from 'fs/promises';
import path from 'path';
import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import type { Language } from '../runtime/config-store';
import { parseBrowserArgv } from './browser-argv';
import {
  BrowserArgsError,
  browserArgsErrorMessage,
  type BrowserArgsErrorCode,
  type BrowserErrorParameters,
} from './browser-args-error';
import type { BrowserCommandSender } from './browser-bridge';
import { BrowserBridgeError, type BrowserBridgeErrorKind } from './browser-errors';
import { playBrowserSpec, readPlaybackSpec } from './browser-playback';

export type BrowserOutput =
  | { readonly ok: true; readonly result: unknown }
  | {
    readonly ok: false;
    readonly errorType: 'args';
    readonly code: BrowserArgsErrorCode;
    readonly message: string;
    readonly parameters?: BrowserErrorParameters;
    readonly detail?: string;
  }
  | {
    readonly ok: false;
    readonly errorType: 'browser';
    readonly code: BrowserBridgeErrorKind | 'command-failed' | 'playback-failed';
    readonly message: string;
    readonly detail?: string;
    readonly result?: unknown;
  };

export type BrowserExecution = {
  readonly exitCode: 0 | 2 | 3;
  readonly json: boolean;
  readonly output: BrowserOutput;
};

export type BrowserExecutionDependencies = {
  readonly sender: BrowserCommandSender;
};

async function readScript(filePath: string): Promise<string> {
  try {
    return await fs.readFile(path.resolve(filePath), 'utf8');
  } catch (error) {
    if (error instanceof Error) {
      throw new BrowserArgsError('file-read-failed', {
        kind: 'script', path: path.resolve(filePath),
      }, error.message);
    }
    throw error;
  }
}

function replaceRunCode(command: BrowserCommand, code: string): BrowserCommand {
  if (command.action !== 'run') {
    throw new BrowserArgsError('internal-command', { action: command.action });
  }
  return { ...command, args: { code } };
}

async function saveJson(filePath: string, value: unknown): Promise<string> {
  const resolved = path.resolve(filePath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  await fs.writeFile(resolved, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return resolved;
}

function stepCount(value: unknown): number {
  if (typeof value !== 'object' || value === null || !('steps' in value)) return 0;
  return Array.isArray(value.steps) ? value.steps.length : 0;
}

async function executeParsed(
  argv: readonly string[],
  dependencies: BrowserExecutionDependencies,
): Promise<BrowserExecution> {
  const invocation = parseBrowserArgv(argv);
  let { command } = invocation;
  if (command.action === 'run') {
    const code = invocation.file === undefined
      ? command.args.code
      : await readScript(invocation.file);
    if (code.length === 0) {
      throw new BrowserArgsError('missing-source', {
        action: 'run', sources: 'code, --code, or --file',
      });
    }
    command = replaceRunCode(command, code);
  }
  if (command.action === 'play') {
    if (invocation.file === undefined) {
      throw new BrowserArgsError('missing-source', { action: 'play', sources: '--file' });
    }
    const spec = await readPlaybackSpec(path.resolve(invocation.file));
    const played = await playBrowserSpec(
      spec,
      dependencies.sender,
      command.tabId,
      command.timeoutMs,
    );
    if (played.failure !== undefined) {
      return {
        exitCode: 3,
        json: invocation.json,
        output: {
          ok: false,
          errorType: 'browser',
          code: played.failure.code,
          message: played.failure.message,
          detail: played.failure.detail,
          result: { steps: played.results.length, results: played.results },
        },
      };
    }
    return {
      exitCode: 0,
      json: invocation.json,
      output: { ok: true, result: { steps: played.results.length, results: played.results } },
    };
  }
  const result = await dependencies.sender.send(command);
  if (command.action === 'screenshot' && invocation.file !== undefined) {
    if (typeof result !== 'object' || result === null || !('dataBase64' in result)
      || typeof result.dataBase64 !== 'string') {
      throw new BrowserArgsError('invalid-response', { field: 'dataBase64' });
    }
    const resolved = path.resolve(invocation.file);
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, Buffer.from(result.dataBase64, 'base64'));
    return {
      exitCode: 0,
      json: invocation.json,
      output: { ok: true, result: { saved: resolved } },
    };
  }
  if (command.action === 'record-stop' && invocation.file !== undefined) {
    const saved = await saveJson(invocation.file, result);
    return {
      exitCode: 0,
      json: invocation.json,
      output: { ok: true, result: { saved, steps: stepCount(result) } },
    };
  }
  return { exitCode: 0, json: invocation.json, output: { ok: true, result } };
}

export async function executeBrowserArgv(
  argv: readonly string[],
  dependencies: BrowserExecutionDependencies,
): Promise<BrowserExecution> {
  const json = argv.includes('--json');
  try {
    return await executeParsed(argv, dependencies);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    if (error instanceof BrowserArgsError) {
      return {
        exitCode: 2,
        json,
        output: {
          ok: false,
          errorType: 'args',
          code: error.code,
          message: error.message,
          parameters: error.parameters,
          ...(error.detail === undefined ? {} : { detail: error.detail }),
        },
      };
    }
    if (error instanceof BrowserBridgeError) {
      return {
        exitCode: 3,
        json,
        output: {
          ok: false,
          errorType: 'browser',
          code: error.kind,
          message: error.message,
          ...(error.detail === undefined ? {} : { detail: error.detail }),
        },
      };
    }
    return {
      exitCode: 3,
      json,
      output: {
        ok: false,
        errorType: 'browser',
        code: 'command-failed',
        message: 'Browser command failed',
        detail: error.message,
      },
    };
  }
}

function browserErrorMessage(
  output: Extract<BrowserOutput, { readonly ok: false }>,
  language: Language,
): string {
  if (output.errorType === 'args') {
    return browserArgsErrorMessage(output.code, output.parameters ?? {}, language);
  }
  if (language === 'en') return output.message;
  return {
    'bridge-unreachable': '无法连接 DOM Pointer 守护进程',
    'extension-not-connected': '浏览器扩展未连接',
    'cmd-timeout-before-ack': '浏览器命令确认超时',
    'cmd-timeout-server': '浏览器命令在守护进程中失败',
    'cmd-timeout': '浏览器命令执行超时',
    'command-failed': '浏览器命令执行失败',
    'playback-failed': '浏览器回放失败',
  }[output.code];
}

export function renderBrowserExecution(execution: BrowserExecution, language: Language): string {
  if (execution.json) return JSON.stringify(execution.output);
  if (!execution.output.ok) {
    const message = browserErrorMessage(execution.output, language);
    const detail = execution.output.detail === undefined ? '' : ` (${execution.output.detail})`;
    return language === 'zh' ? `错误：${message}${detail}` : `Error: ${message}${detail}`;
  }
  return typeof execution.output.result === 'string'
    ? execution.output.result
    : JSON.stringify(execution.output.result, null, 2);
}

export type { BrowserCommandSender } from './browser-bridge';
export { createBrowserBridge } from './browser-bridge';
export { parseBrowserArgv } from './browser-argv';
export { BrowserArgsError } from './browser-args-error';
export { BrowserBridgeError } from './browser-errors';
