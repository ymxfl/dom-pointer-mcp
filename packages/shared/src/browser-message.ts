import type { BrowserCommand } from './browser-command';
import type { BrowserEvent } from './browser-network';

export type BrowserAck = {
  readonly requestId: string;
  readonly accepted: boolean;
};

export type BrowserResult =
  | {
    readonly requestId: string;
    readonly success: true;
    readonly result?: unknown;
    readonly error?: never;
  }
  | {
    readonly requestId: string;
    readonly success: false;
    readonly result?: never;
    readonly error: string;
  };

type EmptyMessageData = Readonly<Record<string, never>>;

export type ExtensionHelloMessage = {
  readonly type: 'extension-hello';
  readonly data: EmptyMessageData;
  readonly timestamp: number;
};

export type PingMessage = {
  readonly type: 'ping';
  readonly data: EmptyMessageData;
  readonly timestamp: number;
};

export type BrowserCommandMessage = {
  readonly type: 'browser-cmd';
  readonly data: BrowserCommand;
  readonly timestamp: number;
};

export type BrowserAckMessage = {
  readonly type: 'browser-ack';
  readonly data: BrowserAck;
  readonly timestamp: number;
};

export type BrowserResultMessage = {
  readonly type: 'browser-result';
  readonly data: BrowserResult;
  readonly timestamp: number;
};

export type BrowserEventMessage = {
  readonly type: 'browser-event';
  readonly data: BrowserEvent;
  readonly timestamp: number;
};

export type BrowserProtocolMessage =
  | ExtensionHelloMessage
  | PingMessage
  | BrowserCommandMessage
  | BrowserAckMessage
  | BrowserResultMessage
  | BrowserEventMessage;
