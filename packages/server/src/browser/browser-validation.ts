import { BROWSER_ACTIONS, type BrowserAction } from '@dom-pointer-mcp/shared/types';
import { BrowserArgsError } from './browser-args-error';
import type { ParsedBrowserOptions } from './browser-options';

const COMMON_OPTIONS = ['json', 'tab', 'timeout'] as const;

const ACTION_OPTIONS: Readonly<Record<BrowserAction, readonly string[]>> = {
  attach: [],
  detach: [],
  status: [],
  navigate: [],
  reload: [],
  back: [],
  forward: [],
  content: ['html'],
  snapshot: [],
  screenshot: ['path'],
  evaluate: [],
  run: ['file', 'code'],
  play: ['file'],
  'record-start': [],
  'record-stop': ['file', 'raw'],
  click: ['x', 'y'],
  hover: ['x', 'y'],
  type: [],
  insert: [],
  paste: [],
  press: ['modifiers'],
  scroll: ['dx', 'dy'],
  waitfor: [],
  upload: [],
  emulate: ['w', 'h', 'dsf', 'mobile', 'reset'],
  tabs: [],
  newtab: [],
  closetab: [],
  dialog: ['text'],
  network: ['filter', 'type', 'limit'],
  'network-get': ['body', 'request-body', 'need-request-body'],
};

const ARITY: Readonly<Record<BrowserAction, readonly [number, number]>> = {
  attach: [0, 0],
  detach: [0, 0],
  status: [0, 0],
  navigate: [1, 1],
  reload: [0, 0],
  back: [0, 0],
  forward: [0, 0],
  content: [0, 0],
  snapshot: [0, 0],
  screenshot: [0, 0],
  evaluate: [1, 1],
  run: [0, 1],
  play: [0, 0],
  'record-start': [0, 0],
  'record-stop': [0, 0],
  click: [0, 1],
  hover: [0, 1],
  type: [2, 2],
  insert: [1, 1],
  paste: [0, 0],
  press: [1, 1],
  scroll: [0, 0],
  waitfor: [1, 1],
  upload: [2, 2],
  emulate: [0, 0],
  tabs: [0, 0],
  newtab: [0, 1],
  closetab: [0, 1],
  dialog: [1, 1],
  network: [0, 0],
  'network-get': [1, 1],
};

export function parseBrowserAction(value: string | undefined): BrowserAction {
  if (value === undefined) throw new BrowserArgsError('missing-action');
  const action = BROWSER_ACTIONS.find((candidate) => candidate === value);
  if (action === undefined) throw new BrowserArgsError('unknown-action', { action: value });
  return action;
}

function suppliedOptions(options: ParsedBrowserOptions): readonly string[] {
  return [...Object.keys(options.values), ...options.flags];
}

export function validateBrowserInvocation(
  action: BrowserAction,
  options: ParsedBrowserOptions,
): void {
  const allowed = new Set([...COMMON_OPTIONS, ...ACTION_OPTIONS[action]]);
  const unsupported = suppliedOptions(options).find((name) => !allowed.has(name));
  if (unsupported !== undefined) {
    throw new BrowserArgsError('unsupported-option', { action, option: unsupported });
  }
  const [minimum, maximum] = ARITY[action];
  const actual = options.positionals.length;
  if (actual < minimum || actual > maximum) {
    const expected = minimum === maximum ? minimum : `${minimum}-${maximum}`;
    throw new BrowserArgsError('invalid-arity', { action, expected, actual });
  }
  const hasX = options.values.x !== undefined;
  const hasY = options.values.y !== undefined;
  if ((action === 'click' || action === 'hover') && hasX !== hasY) {
    throw new BrowserArgsError('paired-options', { first: 'x', second: 'y' });
  }
  if ((action === 'click' || action === 'hover') && actual === 0 && !hasX) {
    throw new BrowserArgsError('missing-source', { action, sources: 'selector or --x/--y' });
  }
  if (action === 'dialog' && !['accept', 'dismiss'].includes(options.positionals[0] ?? '')) {
    throw new BrowserArgsError('invalid-choice', {
      argument: 'dialog', choices: 'accept, dismiss',
    });
  }
  if (action === 'emulate' && options.flags.has('reset')) {
    const mixed = ['w', 'h', 'dsf'].some((name) => options.values[name] !== undefined)
      || options.flags.has('mobile');
    if (mixed) {
      throw new BrowserArgsError('conflicting-options', {
        action, options: '--reset with viewport options',
      });
    }
  }
  if (action === 'emulate' && !options.flags.has('reset')) {
    const hasWidth = options.values.w !== undefined;
    const hasHeight = options.values.h !== undefined;
    if (hasWidth !== hasHeight || !hasWidth) {
      throw new BrowserArgsError('paired-options', { first: 'w', second: 'h' });
    }
  }
  if (action === 'run') {
    const sources = [options.positionals[0], options.values.file, options.values.code]
      .filter((source) => source !== undefined);
    if (sources.length === 0) {
      throw new BrowserArgsError('missing-source', { action, sources: 'code, --code, or --file' });
    }
    if (sources.length > 1) {
      throw new BrowserArgsError('conflicting-options', {
        action, options: 'code, --code, and --file',
      });
    }
  }
  if (action === 'play' && options.values.file === undefined) {
    throw new BrowserArgsError('missing-source', { action, sources: '--file' });
  }
}
