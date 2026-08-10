export const BROWSER_ACTIONS = [
  'attach',
  'detach',
  'status',
  'navigate',
  'reload',
  'back',
  'forward',
  'content',
  'snapshot',
  'screenshot',
  'evaluate',
  'run',
  'play',
  'record-start',
  'record-stop',
  'click',
  'hover',
  'type',
  'insert',
  'paste',
  'press',
  'scroll',
  'waitfor',
  'upload',
  'emulate',
  'tabs',
  'newtab',
  'closetab',
  'dialog',
  'network',
  'network-get',
] as const;

export type BrowserAction = (typeof BROWSER_ACTIONS)[number];

type BrowserCommandVariant<Action extends BrowserAction, Args = never> = {
  readonly requestId: string;
  readonly action: Action;
  readonly tabId?: number;
  readonly timeoutMs?: number;
} & ([Args] extends [never]
  ? { readonly args?: never }
  : { readonly args: Args });

type NoArgsBrowserCommand = BrowserCommandVariant<
| 'attach'
| 'detach'
| 'status'
| 'reload'
| 'back'
| 'forward'
| 'snapshot'
| 'paste'
| 'tabs'
>;

type PointerTarget =
  | {
    readonly selector: string;
    readonly x?: number;
    readonly y?: number;
  }
  | {
    readonly selector?: never;
    readonly x: number;
    readonly y: number;
  };

export type BrowserPlayStep = {
  readonly action: BrowserAction;
  readonly args?: unknown;
  readonly tabId?: number;
  readonly timeoutMs?: number;
};

type UploadArgs = {
  readonly selector: string;
} & (
  | { readonly file: string; readonly files?: never }
  | { readonly file?: never; readonly files: readonly string[] }
);

type EmulateArgs =
  | {
    readonly reset: true;
    readonly width?: never;
    readonly height?: never;
    readonly dsf?: never;
    readonly mobile?: never;
  }
  | {
    readonly reset?: false;
    readonly width: number;
    readonly height: number;
    readonly dsf?: number;
    readonly mobile?: boolean;
  };

export type BrowserCommand =
  | NoArgsBrowserCommand
  | BrowserCommandVariant<'navigate', { readonly url: string }>
  | BrowserCommandVariant<'content', { readonly html?: boolean }>
  | BrowserCommandVariant<'screenshot', { readonly path?: string }>
  | BrowserCommandVariant<'evaluate', { readonly expression: string }>
  | BrowserCommandVariant<'run', { readonly code: string }>
  | BrowserCommandVariant<'play', { readonly steps: readonly BrowserPlayStep[] }>
  | BrowserCommandVariant<'record-start'>
  | BrowserCommandVariant<'record-stop', { readonly raw?: boolean }>
  | BrowserCommandVariant<'click', PointerTarget>
  | BrowserCommandVariant<'hover', PointerTarget>
  | BrowserCommandVariant<
  'type',
  { readonly selector: string; readonly text: string }
  >
  | BrowserCommandVariant<'insert', { readonly text: string }>
  | BrowserCommandVariant<
  'press',
  { readonly key: string; readonly modifiers?: number }
  >
  | BrowserCommandVariant<
  'scroll',
  { readonly dx?: number; readonly dy?: number }
  >
  | BrowserCommandVariant<
  'waitfor',
  { readonly selector: string; readonly timeoutMs?: number }
  >
  | BrowserCommandVariant<'upload', UploadArgs>
  | BrowserCommandVariant<'emulate', EmulateArgs>
  | BrowserCommandVariant<'newtab', { readonly url?: string }>
  | BrowserCommandVariant<'closetab', { readonly id?: number }>
  | BrowserCommandVariant<
  'dialog',
  { readonly accept?: boolean; readonly text?: string }
  >
  | BrowserCommandVariant<
  'network',
  {
    readonly filter?: string;
    readonly type?: string;
    readonly limit?: number;
  }
  >
  | BrowserCommandVariant<
  'network-get',
  {
    readonly reqId: string;
    readonly body?: boolean;
    readonly requestBody?: string;
    readonly needRequestBody?: boolean;
  }
  >;
