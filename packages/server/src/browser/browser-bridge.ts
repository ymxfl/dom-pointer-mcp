import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import { readRuntimeConfig } from '../runtime/config-store';
import { BrowserBridgeError } from './browser-errors';

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_RETRY_DELAYS_MS = [100, 150, 200, 300, 500, 800] as const;
const RETRYABLE_PRE_ACK_ACTIONS = new Set<BrowserCommand['action']>([
  'tabs', 'content', 'waitfor',
]);
const RETRYABLE_SERVER_ERRORS = new Set([
  'extension-not-connected', 'bridge-unreachable', 'cmd-timeout-before-ack', 'cmd-timeout-server',
]);

export interface BrowserSocket extends EventTarget {
  send(data: string): void;
  close(): void;
}

export type BrowserSocketFactory = (url: string) => BrowserSocket;

export type BrowserBridgeOptions = {
  readonly ensureDaemon: () => Promise<void>;
  readonly readPort?: () => Promise<number>;
  readonly createSocket?: BrowserSocketFactory;
  readonly retryDelaysMs?: readonly number[];
  readonly totalBudgetBaseMs?: number;
  readonly now?: () => number;
  readonly sleep?: (milliseconds: number) => Promise<void>;
};

export interface BrowserCommandSender {
  send(command: BrowserCommand): Promise<unknown>;
}

type WireMessage = {
  readonly type: string;
  readonly data: Readonly<Record<string, unknown>>;
};

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseWireMessage(value: unknown): WireMessage | null {
  if (typeof value !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (!isRecord(parsed) || typeof parsed.type !== 'string' || !isRecord(parsed.data)) return null;
  return { type: parsed.type, data: parsed.data };
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, milliseconds); });
}

function messageData(event: Event): unknown {
  return event instanceof MessageEvent ? event.data : undefined;
}

type SendAttempt = {
  readonly command: BrowserCommand;
  readonly port: number;
  readonly createSocket: BrowserSocketFactory;
};

function sendOnce(attempt: SendAttempt): Promise<unknown> {
  const { command } = attempt;
  const commandTimeout = command.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retryableBeforeAck = RETRYABLE_PRE_ACK_ACTIONS.has(command.action);
  return new Promise((resolve, reject) => {
    const socket = attempt.createSocket(`ws://127.0.0.1:${attempt.port}/ws`);
    let settled = false;
    let acked = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (result: { readonly ok: true; readonly value: unknown }
    | { readonly ok: false; readonly error: Error }): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.close();
      if (result.ok) resolve(result.value);
      else reject(result.error);
    };
    const fail = (
      kind: ConstructorParameters<typeof BrowserBridgeError>[0],
      retryable: boolean,
      detail?: string,
    ): void => {
      finish({ ok: false, error: new BrowserBridgeError(kind, retryable, detail) });
    };
    const startResultTimer = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        fail('cmd-timeout', false);
      }, commandTimeout);
    };
    timer = setTimeout(() => {
      fail(
        retryableBeforeAck ? 'cmd-timeout-before-ack' : 'cmd-timeout',
        retryableBeforeAck,
      );
    }, retryableBeforeAck ? Math.min(1500, commandTimeout) : commandTimeout);
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'browser-cmd', data: command, timestamp: Date.now() }));
    });
    socket.addEventListener('error', () => {
      fail(
        'bridge-unreachable',
        retryableBeforeAck && !acked,
        `port ${attempt.port}`,
      );
    });
    socket.addEventListener('message', (event) => {
      const message = parseWireMessage(messageData(event));
      if (message === null || message.data.requestId !== command.requestId) return;
      if (message.type === 'browser-ack') {
        acked = true;
        startResultTimer();
        return;
      }
      if (message.type !== 'browser-result') return;
      if (message.data.success === true) {
        finish({ ok: true, value: message.data.result });
        return;
      }
      const serverError = typeof message.data.error === 'string'
        ? message.data.error
        : 'Browser command failed';
      if (retryableBeforeAck && !acked && RETRYABLE_SERVER_ERRORS.has(serverError)) {
        const kind = serverError === 'extension-not-connected'
          ? 'extension-not-connected'
          : 'cmd-timeout-server';
        fail(kind, true, serverError);
        return;
      }
      finish({
        ok: false,
        error: new BrowserBridgeError('cmd-timeout-server', false, serverError),
      });
    });
  });
}

export function createBrowserBridge(options: BrowserBridgeOptions): BrowserCommandSender {
  const createSocket = options.createSocket ?? ((url: string) => new WebSocket(url));
  const retryDelays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? wait;
  const readPort = options.readPort ?? (async () => (await readRuntimeConfig()).websocketPort);
  return {
    async send(command: BrowserCommand): Promise<unknown> {
      await options.ensureDaemon();
      const port = await readPort();
      const singleTimeout = command.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const totalBudget = Math.max(options.totalBudgetBaseMs ?? 3000, singleTimeout + 5000);
      const deadline = now() + totalBudget;
      let lastError: Error | undefined;
      for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
        const remaining = deadline - now();
        if (remaining <= 0) break;
        const boundedCommand = {
          ...command,
          timeoutMs: Math.min(singleTimeout, remaining),
        } satisfies BrowserCommand;
        try {
          return await sendOnce({ command: boundedCommand, port, createSocket });
        } catch (error) {
          if (!(error instanceof Error)) throw error;
          lastError = error;
          const retryable = error instanceof BrowserBridgeError && error.retryable;
          const delay = retryDelays[attempt];
          if (!retryable || delay === undefined || now() + delay >= deadline) throw error;
          await sleep(delay);
        }
      }
      throw lastError ?? new BrowserBridgeError('cmd-timeout', false, 'total retry budget exceeded');
    },
  };
}
