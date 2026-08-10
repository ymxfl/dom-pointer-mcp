type DaemonAction = 'start' | 'status' | 'stop' | 'restart' | 'logs';
type PointedAction = 'execute' | 'get' | 'list' | 'use' | 'clear' | 'install';

export type StrictCliInvocation =
  | { readonly domain: 'config'; readonly json: boolean }
  | { readonly domain: 'init'; readonly json: boolean; readonly allAgents: boolean }
  | { readonly domain: 'agents'; readonly json: boolean }
  | {
    readonly domain: 'daemon';
    readonly json: boolean;
    readonly action: DaemonAction;
    readonly lineCount: number;
  }
  | {
    readonly domain: 'pointed';
    readonly json: boolean;
    readonly action: PointedAction;
    readonly args: readonly string[];
  }
  | { readonly domain: 'completion'; readonly json: false; readonly shell: 'bash' | 'zsh' };

type ParsedOptions = {
  readonly positionals: readonly string[];
  readonly flags: ReadonlySet<string>;
  readonly values: Readonly<Record<string, string>>;
};

function parseOptions(
  argv: readonly string[],
  booleanOptions: ReadonlySet<string>,
  valueOptions: ReadonlySet<string> = new Set(),
): ParsedOptions | null {
  const positionals: string[] = [];
  const flags = new Set<string>();
  const values: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) return null;
    if (!token.startsWith('--')) {
      positionals.push(token);
    } else {
      const name = token.slice(2);
      if (booleanOptions.has(name)) {
        if (flags.has(name)) return null;
        flags.add(name);
      } else if (valueOptions.has(name)) {
        const value = argv[index + 1];
        if (value === undefined || value.startsWith('--') || values[name] !== undefined) return null;
        values[name] = value;
        index += 1;
      } else {
        return null;
      }
    }
  }
  return { positionals, flags, values };
}

function daemonAction(value: string | undefined): DaemonAction | null {
  if (value === 'start' || value === 'status' || value === 'stop'
    || value === 'restart' || value === 'logs') return value;
  return null;
}

function pointedAction(value: string | undefined): PointedAction | null {
  if (value === 'execute' || value === 'get' || value === 'list'
    || value === 'use' || value === 'clear' || value === 'install') return value;
  return null;
}

function assertNever(value: never): never {
  throw new Error(`Unexpected pointed action: ${value}`);
}

function parseLineCount(value: string | undefined): number | null {
  if (value === undefined) return 100;
  if (!/^\d+$/u.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 1000 ? parsed : null;
}

function validPointedArity(action: PointedAction, count: number): boolean {
  switch (action) {
    case 'execute':
    case 'get': return count <= 2;
    case 'list':
    case 'install': return count === 0;
    case 'use': return count >= 1 && count <= 3;
    case 'clear': return count <= 1;
    default: return assertNever(action);
  }
}

function parseDaemon(
  domain: 'daemon' | 'start' | 'status',
  argv: readonly string[],
): StrictCliInvocation | null {
  const parsed = parseOptions(argv, new Set(['json']), new Set(['lines']));
  if (parsed === null) return null;
  const hiddenAction = domain === 'start' || domain === 'status' ? domain : undefined;
  const action = hiddenAction ?? daemonAction(parsed.positionals[0]);
  const expectedPositionals = hiddenAction === undefined ? 1 : 0;
  const invalidArity = parsed.positionals.length !== expectedPositionals;
  if (action === null || action === undefined || invalidArity) {
    return null;
  }
  const { lines } = parsed.values;
  if (action !== 'logs' && lines !== undefined) return null;
  const lineCount = parseLineCount(lines);
  if (lineCount === null) return null;
  return {
    domain: 'daemon',
    action,
    lineCount,
    json: parsed.flags.has('json'),
  };
}

function parsePointed(argv: readonly string[]): StrictCliInvocation | null {
  const parsed = parseOptions(argv, new Set(['json']));
  if (parsed === null) return null;
  const [rawAction, ...args] = parsed.positionals;
  const action = pointedAction(rawAction);
  if (action === null || !validPointedArity(action, args.length)) return null;
  return {
    domain: 'pointed',
    action,
    args,
    json: parsed.flags.has('json'),
  };
}

export function parseStrictCliInvocation(
  domain: string,
  argv: readonly string[],
): StrictCliInvocation | null | undefined {
  if (domain === 'start' || domain === 'status' || domain === 'daemon') {
    return parseDaemon(domain, argv);
  }
  if (domain === 'pointed') return parsePointed(argv);
  if (domain === 'config' || domain === 'init') {
    const flags = domain === 'init' ? new Set(['all', 'json']) : new Set(['json']);
    const parsed = parseOptions(argv, flags);
    if (parsed === null || parsed.positionals.length !== 0) return null;
    return domain === 'config'
      ? { domain, json: parsed.flags.has('json') }
      : { domain, json: parsed.flags.has('json'), allAgents: parsed.flags.has('all') };
  }
  if (domain === 'agents') {
    const parsed = parseOptions(argv, new Set(['json']));
    if (parsed === null || parsed.positionals.length !== 1 || parsed.positionals[0] !== 'init') {
      return null;
    }
    return { domain, json: parsed.flags.has('json') };
  }
  if (domain === 'completion') {
    const parsed = parseOptions(argv, new Set());
    const shell = parsed?.positionals[0];
    if (parsed === null || parsed.positionals.length !== 1 || (shell !== 'bash' && shell !== 'zsh')) {
      return null;
    }
    return { domain, shell, json: false };
  }
  return undefined;
}
