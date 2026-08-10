import { BrowserArgsError } from './browser-args-error';

export type ParsedBrowserOptions = {
  readonly positionals: readonly string[];
  readonly values: Readonly<Record<string, string>>;
  readonly flags: ReadonlySet<string>;
};

const BOOLEAN_OPTIONS = new Set([
  'json', 'html', 'mobile', 'reset', 'body', 'raw', 'need-request-body',
]);
const VALUE_OPTIONS = new Set([
  'tab', 'path', 'filter', 'type', 'limit', 'timeout', 'w', 'h', 'text', 'dy', 'dx',
  'x', 'y', 'modifiers', 'file', 'code', 'request-body', 'dsf',
]);

export function parseBrowserOptions(argv: readonly string[]): ParsedBrowserOptions {
  const positionals: string[] = [];
  const values: Record<string, string> = {};
  const flags = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token !== undefined && !token.startsWith('--')) {
      positionals.push(token);
    } else if (token !== undefined) {
      const name = token.slice(2);
      if (BOOLEAN_OPTIONS.has(name)) {
        flags.add(name);
      } else {
        if (!VALUE_OPTIONS.has(name)) {
          throw new BrowserArgsError('unknown-option', { option: name });
        }
        const value = argv[index + 1];
        if (value === undefined || value.startsWith('--')) {
          throw new BrowserArgsError('missing-option-value', { option: name });
        }
        values[name] = value;
        index += 1;
      }
    }
  }
  return { positionals, values, flags };
}

export function requiredBrowserArg(
  value: string | undefined,
  action: string,
  argument: string,
): string {
  if (value === undefined || value.length === 0) {
    throw new BrowserArgsError('invalid-arity', {
      action, expected: 1, actual: 0, argument,
    });
  }
  return value;
}

export function numberBrowserOption(
  options: ParsedBrowserOptions,
  name: string,
): number | undefined {
  const value = options.values[name];
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new BrowserArgsError('invalid-number', { option: name });
  return parsed;
}

export function integerBrowserOption(
  options: ParsedBrowserOptions,
  name: string,
): number | undefined {
  const raw = options.values[name];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    throw new BrowserArgsError('invalid-integer', { option: name, argument: `--${name}` });
  }
  return value;
}

export function rangedBrowserOption(
  options: ParsedBrowserOptions,
  name: string,
  range: { readonly min: number; readonly max: number; readonly integer: boolean },
): number | undefined {
  const parsed = range.integer
    ? integerBrowserOption(options, name)
    : numberBrowserOption(options, name);
  if (parsed === undefined) return undefined;
  if (parsed < range.min || parsed > range.max) {
    throw new BrowserArgsError('out-of-range', {
      option: name,
      argument: `--${name}`,
      min: range.min,
      max: range.max,
    });
  }
  return parsed;
}
