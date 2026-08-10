import type ReconnectingWebSocket from 'reconnecting-websocket';
import {
  ConnectionStatus,
  type BrowserCommand,
  type BrowserEvent,
  type BrowserResult,
  type PointerHistoryClearResponse,
  type PointerHistoryGetResponse,
  type PointerHistoryListResponse,
  type PointerMessage,
  PointerMessageType,
  type PointerSelectionAck,
  type RawPointedSelection,
} from '@dom-pointer-mcp/shared/types';
import logger from '../utils/logger';
import {
  PointerSocketTransport,
  type StatusCallback,
} from './pointer-socket-transport';

export type { StatusCallback } from './pointer-socket-transport';

type MessageListener = NonNullable<ReconnectingWebSocket['onmessage']>;
type CloseListener = NonNullable<ReconnectingWebSocket['onclose']>;
type ErrorListener = NonNullable<ReconnectingWebSocket['onerror']>;

type RequestListeners = {
  message?: MessageListener;
  close?: CloseListener;
  error?: ErrorListener;
};

type RequestOptions = {
  readonly requestId?: string;
  readonly statusCallback?: StatusCallback;
  readonly timeoutMessage?: string;
};

type PointerRequest = {
  readonly requestType: PointerMessageType;
  readonly responseType: PointerMessageType;
  readonly data: object;
  readonly port: number;
  readonly options?: RequestOptions;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

function removeRequestListeners(
  socket: ReconnectingWebSocket,
  listeners: RequestListeners,
): void {
  if (listeners.message) socket.removeEventListener('message', listeners.message);
  if (listeners.close) socket.removeEventListener('close', listeners.close);
  if (listeners.error) socket.removeEventListener('error', listeners.error);
}

export class ElementSenderService {
  private readonly socketTransport = new PointerSocketTransport();

  private readonly SEND_RETRY_MAX_ATTEMPTS = 5;

  private readonly SEND_RETRY_INTERVAL = 1000;

  private readonly REQUEST_TIMEOUT = 5000;

  onBrowserCommand(handler: (command: BrowserCommand) => void): void {
    this.socketTransport.onBrowserCommand(handler);
  }

  keepAlive(enabled: boolean): void {
    this.socketTransport.keepAlive(enabled);
  }

  async connect(port: number): Promise<boolean> {
    return this.socketTransport.connect(port);
  }

  disconnect(): void {
    this.socketTransport.disconnect();
  }

  async sendBrowserResult(result: BrowserResult, port: number): Promise<void> {
    await this.socketTransport.sendBrowserResult(result, port);
  }

  async sendBrowserEvent(event: BrowserEvent, port: number): Promise<void> {
    await this.socketTransport.sendBrowserEvent(event, port);
  }

  get connected(): boolean {
    return this.socketTransport.connected;
  }

  async sendSelection(
    selection: RawPointedSelection,
    port: number,
    statusCallback?: StatusCallback,
  ): Promise<PointerSelectionAck> {
    const requestId = this.createRequestId();
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.SEND_RETRY_MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 0) {
        this.socketTransport.disconnect();
        statusCallback?.(ConnectionStatus.CONNECTING);
        await sleep(this.SEND_RETRY_INTERVAL);
      }
      try {
        const ack = await this.sendRequest<PointerSelectionAck>({
          requestType: PointerMessageType.SELECTION_SENT,
          responseType: PointerMessageType.SELECTION_ACK,
          data: selection,
          port,
          options: {
            requestId,
            statusCallback,
            timeoutMessage: 'Selection acknowledgment timeout',
          },
        });
        if (!ack.success || !ack.selectionId) {
          throw new Error(ack.error ?? 'Daemon failed to persist selection');
        }
        statusCallback?.(ConnectionStatus.SENT);
        return ack;
      } catch (error) {
        lastError = error as Error;
        logger.warn(`Selection send attempt ${attempt + 1} failed:`, lastError);
      }
    }

    const detail = lastError?.message ?? 'unknown error';
    const error = new Error(
      `Failed to send after ${this.SEND_RETRY_MAX_ATTEMPTS} attempts: ${detail}`,
    );
    statusCallback?.(ConnectionStatus.ERROR, error.message);
    this.socketTransport.disconnect();
    throw error;
  }

  async listHistory(port: number): Promise<PointerHistoryListResponse> {
    return this.sendRequest({
      requestType: PointerMessageType.HISTORY_LIST_REQUEST,
      responseType: PointerMessageType.HISTORY_LIST_RESPONSE,
      data: {},
      port,
    });
  }

  async getHistorySelection(
    selectionId: string,
    port: number,
  ): Promise<PointerHistoryGetResponse> {
    return this.sendRequest({
      requestType: PointerMessageType.HISTORY_GET_REQUEST,
      responseType: PointerMessageType.HISTORY_GET_RESPONSE,
      data: { selectionId },
      port,
    });
  }

  async clearHistory(
    selectionId: string | undefined,
    port: number,
  ): Promise<PointerHistoryClearResponse> {
    return this.sendRequest({
      requestType: PointerMessageType.HISTORY_CLEAR_REQUEST,
      responseType: PointerMessageType.HISTORY_CLEAR_RESPONSE,
      data: selectionId ? { selectionId } : {},
      port,
    });
  }

  private async sendRequest<T extends { requestId: string }>(
    request: PointerRequest,
  ): Promise<T> {
    const {
      requestType,
      responseType,
      data,
      port,
      options = {},
    } = request;
    const socket = await this.socketTransport.acquire(port, options.statusCallback);
    const requestId = options.requestId ?? this.createRequestId();
    options.statusCallback?.(ConnectionStatus.SENDING);
    try {
      return await new Promise<T>((resolve, reject) => {
        const listeners: RequestListeners = {};
        const timeout = setTimeout(() => {
          removeRequestListeners(socket, listeners);
          reject(new Error(options.timeoutMessage ?? 'History request timeout'));
        }, this.REQUEST_TIMEOUT);
        const finish = (): void => {
          clearTimeout(timeout);
          removeRequestListeners(socket, listeners);
        };
        listeners.close = () => {
          finish();
          reject(new Error('WebSocket closed'));
        };
        listeners.error = () => {
          finish();
          reject(new Error('WebSocket error'));
        };
        listeners.message = (event) => {
          try {
            const message: PointerMessage = JSON.parse(String(event.data));
            if (message.type !== responseType || message.data?.requestId !== requestId) return;
            finish();
            resolve(message.data as T);
          } catch (error) {
            finish();
            reject(error);
          }
        };
        socket.addEventListener('message', listeners.message);
        socket.addEventListener('close', listeners.close);
        socket.addEventListener('error', listeners.error);
        try {
          socket.send(JSON.stringify({
            type: requestType,
            data: { ...data, requestId },
            timestamp: Date.now(),
          }));
        } catch (error) {
          finish();
          reject(error instanceof Error ? error : new Error('WebSocket send failed'));
        }
      });
    } finally {
      this.socketTransport.release();
    }
  }

  private createRequestId(): string {
    return globalThis.crypto?.randomUUID?.()
      ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
