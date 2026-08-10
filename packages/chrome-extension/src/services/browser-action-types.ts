import type { BrowserEvent, NetworkEntry } from '@dom-pointer-mcp/shared/types';

export interface DebuggerClient {
  readonly isAttached: (tabId: number) => boolean;
  readonly attach: (tabId: number) => Promise<void>;
  readonly detach: (tabId: number) => Promise<void>;
  readonly send: (
    tabId: number,
    method: string,
    params?: Record<string, unknown>,
  ) => Promise<unknown>;
}

export interface NetworkClient {
  readonly enable: (tabId: number, onEntry: (entry: NetworkEntry) => void) => Promise<void>;
  readonly disable: (tabId: number) => Promise<void>;
  readonly query: (
    tabId: number,
    query: { readonly filter?: string; readonly type?: string; readonly limit?: number },
  ) => readonly NetworkEntry[];
  readonly getEntry?: (tabId: number, requestId: string) => NetworkEntry | undefined;
  readonly getBody: (
    tabId: number,
    requestId: string,
  ) => Promise<{ readonly body: string; readonly base64: boolean }>;
  readonly getRequestBody: (
    tabId: number,
    requestId: string,
  ) => Promise<{ readonly requestBody: string }>;
}

export type RunnerResult =
  | {
    readonly success: true;
    readonly result?: unknown;
    readonly error?: never;
  }
  | {
    readonly success: false;
    readonly result?: never;
    readonly error: string;
  };

export type RunnerOptions = {
  readonly isSessionTab: (tabId: number) => boolean;
  readonly onNetworkEntry: (event: BrowserEvent) => void;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function field(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown browser automation error';
}
