import { randomUUID } from 'crypto';
import type { BrowserAction, BrowserCommand } from '@dom-pointer-mcp/shared/types';
import { BrowserArgsError } from './browser-args-error';
import {
  numberBrowserOption,
  parseBrowserOptions,
  rangedBrowserOption,
  requiredBrowserArg,
  type ParsedBrowserOptions,
} from './browser-options';
import { parseBrowserAction, validateBrowserInvocation } from './browser-validation';

export type BrowserInvocation = {
  readonly command: BrowserCommand;
  readonly json: boolean;
  readonly file?: string;
  readonly raw?: boolean;
};

function pointerArgs(options: ParsedBrowserOptions, action: 'click' | 'hover'):
Extract<BrowserCommand, { readonly action: 'click' }>['args'] {
  const selector = options.positionals[0];
  const x = numberBrowserOption(options, 'x');
  const y = numberBrowserOption(options, 'y');
  if (selector !== undefined) {
    return {
      selector,
      ...(x === undefined ? {} : { x }),
      ...(y === undefined ? {} : { y }),
    };
  }
  if (x === undefined || y === undefined) {
    throw new BrowserArgsError('missing-source', {
      action, sources: 'selector or --x/--y',
    });
  }
  return { x, y };
}

function positiveIntegerArgument(value: string, argument: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new BrowserArgsError('invalid-integer', { argument });
  }
  if (parsed < 1) {
    throw new BrowserArgsError('out-of-range', {
      argument, min: 1, max: Number.MAX_SAFE_INTEGER,
    });
  }
  return parsed;
}

function createCommand(action: BrowserAction, options: ParsedBrowserOptions): BrowserCommand {
  const requestId = randomUUID();
  const tabId = rangedBrowserOption(options, 'tab', {
    min: 1, max: Number.MAX_SAFE_INTEGER, integer: true,
  });
  const timeoutSeconds = rangedBrowserOption(options, 'timeout', {
    min: 1, max: 120, integer: false,
  });
  const timeoutMs = timeoutSeconds === undefined ? undefined : timeoutSeconds * 1000;
  const common = {
    requestId,
    ...(tabId === undefined ? {} : { tabId }),
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  };
  switch (action) {
    case 'attach': case 'detach': case 'status': case 'reload': case 'back': case 'forward':
    case 'snapshot': case 'paste': case 'tabs':
      return { ...common, action };
    case 'navigate': return {
      ...common,
      action,
      args: { url: requiredBrowserArg(options.positionals[0], action, 'url') },
    };
    case 'content': return { ...common, action, args: { html: options.flags.has('html') } };
    case 'screenshot': return {
      ...common,
      action,
      args: { ...(options.values.path === undefined ? {} : { path: options.values.path }) },
    };
    case 'evaluate': return {
      ...common,
      action,
      args: {
        expression: requiredBrowserArg(options.positionals[0], action, 'expression'),
      },
    };
    case 'run': return {
      ...common,
      action,
      args: { code: options.values.code ?? options.positionals[0] ?? '' },
    };
    case 'play': return { ...common, action, args: { steps: [] } };
    case 'record-start': return { ...common, action };
    case 'record-stop': return { ...common, action, args: { raw: options.flags.has('raw') } };
    case 'click': case 'hover': return { ...common, action, args: pointerArgs(options, action) };
    case 'type': return {
      ...common,
      action,
      args: {
        selector: requiredBrowserArg(options.positionals[0], action, 'selector'),
        text: requiredBrowserArg(options.positionals[1], action, 'text'),
      },
    };
    case 'insert': return {
      ...common,
      action,
      args: { text: requiredBrowserArg(options.positionals[0], action, 'text') },
    };
    case 'press': {
      const modifiers = rangedBrowserOption(options, 'modifiers', {
        min: 0, max: Number.MAX_SAFE_INTEGER, integer: true,
      });
      return {
        ...common,
        action,
        args: {
          key: requiredBrowserArg(options.positionals[0], action, 'key'),
          ...(modifiers === undefined ? {} : { modifiers }),
        },
      };
    }
    case 'scroll': {
      const dx = numberBrowserOption(options, 'dx');
      const dy = numberBrowserOption(options, 'dy');
      return {
        ...common,
        action,
        args: {
          ...(dx === undefined ? {} : { dx }),
          ...(dy === undefined ? {} : { dy }),
        },
      };
    }
    case 'waitfor': return {
      ...common,
      action,
      args: {
        selector: requiredBrowserArg(options.positionals[0], action, 'selector'),
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      },
    };
    case 'upload': return {
      ...common,
      action,
      args: {
        selector: requiredBrowserArg(options.positionals[0], action, 'selector'),
        file: requiredBrowserArg(options.positionals[1], action, 'file'),
      },
    };
    case 'emulate': {
      if (options.flags.has('reset')) return { ...common, action, args: { reset: true } };
      const width = rangedBrowserOption(options, 'w', {
        min: 1, max: 100_000, integer: true,
      });
      const height = rangedBrowserOption(options, 'h', {
        min: 1, max: 100_000, integer: true,
      });
      if (width === undefined || height === undefined) {
        throw new BrowserArgsError('paired-options', { first: 'w', second: 'h' });
      }
      const dsf = rangedBrowserOption(options, 'dsf', { min: 0.1, max: 100, integer: false });
      return {
        ...common,
        action,
        args: {
          width,
          height,
          mobile: options.flags.has('mobile'),
          ...(dsf === undefined ? {} : { dsf }),
        },
      };
    }
    case 'newtab': return {
      ...common,
      action,
      args: {
        ...(options.positionals[0] === undefined ? {} : { url: options.positionals[0] }),
      },
    };
    case 'closetab': return {
      ...common,
      action,
      args: {
        ...(options.positionals[0] === undefined
          ? {} : { id: positiveIntegerArgument(options.positionals[0], 'closetab id') }),
      },
    };
    case 'dialog': return {
      ...common,
      action,
      args: {
        accept: options.positionals[0] !== 'dismiss',
        ...(options.values.text === undefined ? {} : { text: options.values.text }),
      },
    };
    case 'network': {
      const limit = rangedBrowserOption(options, 'limit', { min: 1, max: 500, integer: true });
      return {
        ...common,
        action,
        args: {
          ...(options.values.filter === undefined ? {} : { filter: options.values.filter }),
          ...(options.values.type === undefined ? {} : { type: options.values.type }),
          ...(limit === undefined ? {} : { limit }),
        },
      };
    }
    case 'network-get': return {
      ...common,
      action,
      args: {
        reqId: requiredBrowserArg(options.positionals[0], action, 'reqId'),
        body: options.flags.has('body'),
        ...(options.values['request-body'] === undefined
          ? {} : { requestBody: options.values['request-body'] }),
        ...(options.flags.has('need-request-body') ? { needRequestBody: true } : {}),
      },
    };
    default: throw new BrowserArgsError('internal-command', { action });
  }
}

export function parseBrowserArgv(argv: readonly string[]): BrowserInvocation {
  const action = parseBrowserAction(argv[0]);
  const options = parseBrowserOptions(argv.slice(1));
  validateBrowserInvocation(action, options);
  const file = options.values.file ?? options.values.path;
  return {
    command: createCommand(action, options),
    json: options.flags.has('json'),
    ...(file === undefined ? {} : { file }),
    ...(action === 'record-stop' ? { raw: options.flags.has('raw') } : {}),
  };
}
