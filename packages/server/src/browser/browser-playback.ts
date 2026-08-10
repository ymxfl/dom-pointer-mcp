import fs from 'fs/promises';
import { randomUUID } from 'crypto';
import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import { parseBrowserArgv } from './browser-argv';
import { BrowserArgsError } from './browser-args-error';
import type { BrowserCommandSender } from './browser-bridge';

type PlaybackResult = {
  readonly index: number;
  readonly action: string;
  readonly result: unknown;
};

export type PlaybackFailure = {
  readonly code: 'playback-failed';
  readonly message: string;
  readonly detail: string;
  readonly results: readonly PlaybackResult[];
};

type PlaybackSpec = {
  readonly tabId?: number;
  readonly steps: readonly unknown[];
};

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSpec(value: unknown): PlaybackSpec {
  const source = Array.isArray(value) ? { steps: value } : value;
  if (!isRecord(source) || !Array.isArray(source.steps) || source.steps.length === 0) {
    throw new BrowserArgsError('invalid-playback', {
      reason: 'steps must be a non-empty array',
    });
  }
  const { tabId } = source;
  if (tabId !== undefined && (typeof tabId !== 'number' || !Number.isInteger(tabId))) {
    throw new BrowserArgsError('invalid-playback', {
      reason: 'tabId must be a positive integer',
    });
  }
  return { steps: source.steps, ...(tabId === undefined ? {} : { tabId }) };
}

function option(tokens: string[], name: string, value: unknown): void {
  if (value === undefined) return;
  if (typeof value === 'boolean') {
    if (value) tokens.push(`--${name}`);
    return;
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new BrowserArgsError('invalid-playback', {
      reason: `option ${name} has invalid type`,
    });
  }
  tokens.push(`--${name}`, String(value));
}

function stepTokens(action: string, args: Readonly<Record<string, unknown>>): string[] {
  const tokens = [action];
  switch (action) {
    case 'navigate': option(tokens, 'url', undefined); tokens.push(String(args.url ?? '')); break;
    case 'evaluate': tokens.push(String(args.expression ?? '')); break;
    case 'click': case 'hover':
      if (typeof args.selector === 'string') tokens.push(args.selector);
      option(tokens, 'x', args.x); option(tokens, 'y', args.y); break;
    case 'type': tokens.push(String(args.selector ?? ''), String(args.text ?? '')); break;
    case 'insert': tokens.push(String(args.text ?? '')); break;
    case 'press': tokens.push(String(args.key ?? '')); option(tokens, 'modifiers', args.modifiers); break;
    case 'scroll': option(tokens, 'dx', args.dx); option(tokens, 'dy', args.dy); break;
    case 'content': option(tokens, 'html', args.html); break;
    case 'waitfor': tokens.push(String(args.selector ?? '')); break;
    case 'upload': {
      tokens.push(String(args.selector ?? ''));
      const file = args.file ?? (Array.isArray(args.files) ? args.files[0] : undefined);
      tokens.push(String(file ?? ''));
      break;
    }
    case 'emulate':
      option(tokens, 'reset', args.reset); option(tokens, 'w', args.width);
      option(tokens, 'h', args.height); option(tokens, 'dsf', args.dsf); option(tokens, 'mobile', args.mobile); break;
    case 'newtab': if (typeof args.url === 'string') tokens.push(args.url); break;
    case 'closetab': if (typeof args.id === 'number') tokens.push(String(args.id)); break;
    case 'dialog': tokens.push(args.accept === false ? 'dismiss' : 'accept'); option(tokens, 'text', args.text); break;
    case 'network': option(tokens, 'filter', args.filter); option(tokens, 'type', args.type); option(tokens, 'limit', args.limit); break;
    case 'network-get':
      tokens.push(String(args.reqId ?? '')); option(tokens, 'body', args.body);
      option(tokens, 'request-body', args.requestBody); option(tokens, 'need-request-body', args.needRequestBody); break;
    case 'screenshot': option(tokens, 'path', args.path); break;
    case 'run': option(tokens, 'code', args.code); break;
    case 'attach': case 'detach': case 'status': case 'reload': case 'back': case 'forward':
    case 'snapshot': case 'paste': case 'tabs': case 'record-start': case 'record-stop':
      break;
    case 'play': throw new BrowserArgsError('nested-play');
    default: throw new BrowserArgsError('unknown-action', { action });
  }
  return tokens;
}

function parseStep(
  value: unknown,
  index: number,
  inheritedTab?: number,
  inheritedTimeout?: number,
): BrowserCommand | {
    readonly action: 'sleep'; readonly milliseconds: number;
  } {
  if (!isRecord(value)) {
    throw new BrowserArgsError('invalid-playback', {
      reason: `step ${index + 1} must be an object`,
    });
  }
  const action = value.action ?? value.cmd;
  if (typeof action !== 'string' || action.length === 0) {
    throw new BrowserArgsError('invalid-playback', {
      reason: `step ${index + 1} requires action`,
    });
  }
  const args = value.args === undefined ? {} : value.args;
  if (!isRecord(args)) {
    throw new BrowserArgsError('invalid-playback', {
      reason: `step ${index + 1} args must be an object`,
    });
  }
  if (action === 'sleep') {
    const milliseconds = args.ms ?? args.timeoutMs ?? 1000;
    if (typeof milliseconds !== 'number' || milliseconds < 0) {
      throw new BrowserArgsError('invalid-playback', {
        reason: `step ${index + 1} sleep duration must be nonnegative`,
      });
    }
    return { action, milliseconds };
  }
  const { tabId: ownTab } = value;
  const ownTimeout = value.timeoutMs
    ?? (typeof value.timeout === 'number' ? value.timeout * 1000 : undefined);
  if (ownTab !== undefined && (typeof ownTab !== 'number' || !Number.isInteger(ownTab))) {
    throw new BrowserArgsError('invalid-playback', {
      reason: `step ${index + 1} tabId must be a positive integer`,
    });
  }
  if (ownTimeout !== undefined && typeof ownTimeout !== 'number') {
    throw new BrowserArgsError('invalid-playback', {
      reason: `step ${index + 1} timeoutMs must be a number`,
    });
  }
  const { command } = parseBrowserArgv(stepTokens(action, args));
  const tabId = ownTab ?? inheritedTab;
  const timeoutMs = ownTimeout ?? inheritedTimeout;
  return {
    ...command,
    requestId: randomUUID(),
    ...(tabId === undefined ? {} : { tabId }),
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  } satisfies BrowserCommand;
}

export async function readPlaybackSpec(filePath: string): Promise<PlaybackSpec> {
  let content: string;
  try {
    content = await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if (error instanceof Error) {
      throw new BrowserArgsError(
        'file-read-failed',
        { kind: 'playback', path: filePath },
        error.message,
      );
    }
    throw error;
  }
  try {
    const value: unknown = JSON.parse(content);
    return parseSpec(value);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new BrowserArgsError(
        'invalid-playback',
        { reason: 'file is not valid JSON' },
        error.message,
      );
    }
    throw error;
  }
}

export async function playBrowserSpec(
  spec: PlaybackSpec,
  sender: BrowserCommandSender,
  inheritedTab?: number,
  inheritedTimeout?: number,
): Promise<{ readonly results: readonly PlaybackResult[]; readonly failure?: PlaybackFailure }> {
  const results: PlaybackResult[] = [];
  for (let index = 0; index < spec.steps.length; index += 1) {
    try {
      const command = parseStep(
        spec.steps[index],
        index,
        inheritedTab ?? spec.tabId,
        inheritedTimeout,
      );
      if (command.action === 'sleep') {
        await new Promise<void>((resolve) => { setTimeout(resolve, command.milliseconds); });
        results.push({ index, action: command.action, result: { slept: command.milliseconds } });
      } else {
        const result = await sender.send(command);
        results.push({ index, action: command.action, result });
      }
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      return {
        results,
        failure: {
          code: 'playback-failed',
          message: 'Browser playback failed',
          detail: error.message,
          results,
        },
      };
    }
  }
  return { results };
}
