import type { Language } from '../runtime/config-store';

export type BrowserArgsErrorCode =
  | 'missing-action'
  | 'unknown-action'
  | 'unknown-option'
  | 'missing-option-value'
  | 'invalid-number'
  | 'invalid-integer'
  | 'out-of-range'
  | 'invalid-arity'
  | 'invalid-choice'
  | 'paired-options'
  | 'unsupported-option'
  | 'conflicting-options'
  | 'missing-source'
  | 'file-read-failed'
  | 'invalid-playback'
  | 'nested-play'
  | 'invalid-response'
  | 'internal-command';

export type BrowserErrorParameters = Readonly<Record<string, string | number>>;

function value(parameters: BrowserErrorParameters, name: string): string | number {
  return parameters[name] ?? name;
}

function assertNever(code: never): never {
  throw new Error(`Unexpected browser argument error code: ${code}`);
}

export function browserArgsErrorMessage(
  code: BrowserArgsErrorCode,
  parameters: BrowserErrorParameters,
  language: Language,
): string {
  const action = value(parameters, 'action');
  const option = value(parameters, 'option');
  const argument = value(parameters, 'argument');
  if (language === 'zh') {
    switch (code) {
      case 'missing-action': return '缺少浏览器动作';
      case 'unknown-action': return `未知浏览器动作 ${action}`;
      case 'unknown-option': return `未知选项 --${option}`;
      case 'missing-option-value': return `--${option} 缺少值`;
      case 'invalid-number': return `--${option} 必须是有限数字`;
      case 'invalid-integer': return `${argument} 必须是整数`;
      case 'out-of-range': return `${argument} 必须在 ${value(parameters, 'min')} 到 ${value(parameters, 'max')} 之间`;
      case 'invalid-arity': return `${action} 需要 ${value(parameters, 'expected')} 个位置参数，实际为 ${value(parameters, 'actual')} 个`;
      case 'invalid-choice': return `${argument} 必须是 ${String(value(parameters, 'choices')).replaceAll(', ', ' 或 ')}`;
      case 'paired-options': return `--${value(parameters, 'first')} 和 --${value(parameters, 'second')} 必须同时提供`;
      case 'unsupported-option': return `${action} 不支持 --${option}`;
      case 'conflicting-options': return `${action} 的参数来源相互冲突：${value(parameters, 'options')}`;
      case 'missing-source': return `${action} 缺少输入来源：${value(parameters, 'sources')}`;
      case 'file-read-failed': return `无法读取${value(parameters, 'kind')}文件 ${value(parameters, 'path')}`;
      case 'invalid-playback': return `浏览器回放用例无效：${value(parameters, 'reason')}`;
      case 'nested-play': return '回放步骤不支持嵌套 play';
      case 'invalid-response': return `浏览器响应缺少 ${value(parameters, 'field')}`;
      case 'internal-command': return `内部浏览器命令无效：${action}`;
      default: return assertNever(code);
    }
  }
  switch (code) {
    case 'missing-action': return 'Browser action is required';
    case 'unknown-action': return `Unknown browser action: ${action}`;
    case 'unknown-option': return `Unknown option: --${option}`;
    case 'missing-option-value': return `--${option} requires a value`;
    case 'invalid-number': return `--${option} must be a finite number`;
    case 'invalid-integer': return `${argument} must be an integer`;
    case 'out-of-range': return `${argument} must be between ${value(parameters, 'min')} and ${value(parameters, 'max')}`;
    case 'invalid-arity': return `${action} expects exactly ${value(parameters, 'expected')} positional argument${value(parameters, 'expected') === 1 ? '' : 's'}`;
    case 'invalid-choice': return `${argument} must be one of: ${value(parameters, 'choices')}`;
    case 'paired-options': return `--${value(parameters, 'first')} and --${value(parameters, 'second')} must be provided together`;
    case 'unsupported-option': return `${action} does not support --${option}`;
    case 'conflicting-options': return `${action} has conflicting input sources: ${value(parameters, 'options')}`;
    case 'missing-source': return `${action} requires one of: ${value(parameters, 'sources')}`;
    case 'file-read-failed': return `Cannot read ${value(parameters, 'kind')} file: ${value(parameters, 'path')}`;
    case 'invalid-playback': return `Invalid browser playback spec: ${value(parameters, 'reason')}`;
    case 'nested-play': return 'Playback steps cannot contain nested play actions';
    case 'invalid-response': return `Browser response is missing ${value(parameters, 'field')}`;
    case 'internal-command': return `Invalid internal browser command: ${action}`;
    default: return assertNever(code);
  }
}

export class BrowserArgsError extends Error {
  public readonly name = 'BrowserArgsError';

  public constructor(
    public readonly code: BrowserArgsErrorCode,
    public readonly parameters: BrowserErrorParameters = {},
    public readonly detail?: string,
  ) {
    super(browserArgsErrorMessage(code, parameters, 'en'));
  }
}
