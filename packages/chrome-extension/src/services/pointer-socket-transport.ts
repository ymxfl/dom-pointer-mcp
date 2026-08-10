import ReconnectingWebSocket from 'reconnecting-websocket';
import {
  ConnectionStatus,
  PointerMessageType,
  type BrowserCommand,
  type BrowserEvent,
  type BrowserResult,
} from '@dom-pointer-mcp/shared/types';
import logger from '../utils/logger';
import { parseBrowserCommand, protocolMessage } from './pointer-protocol';

type OpenListener = NonNullable<ReconnectingWebSocket['onopen']>;

type ConnectionListeners = {
  open?: OpenListener;
};

type ConnectionAttempt = {
  readonly port: number;
  readonly socket: ReconnectingWebSocket;
  readonly promise: Promise<boolean>;
  readonly cancel: () => void;
};

export type StatusCallback = (status: ConnectionStatus, error?: string) => void;

function removeConnectionListeners(
  socket: ReconnectingWebSocket,
  listeners: ConnectionListeners,
): void {
  if (listeners.open) socket.removeEventListener('open', listeners.open);
}

export class PointerSocketTransport {
  private socket: ReconnectingWebSocket | null = null;

  private currentPort: number | null = null;

  private connectionAttempt: ConnectionAttempt | null = null;

  private idleTimeout: ReturnType<typeof setTimeout> | null = null;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  private browserCommandHandler: ((command: BrowserCommand) => void) | null = null;

  private keepAliveEnabled = false;

  private readonly IDLE_DURATION = 10000;

  private readonly CONNECTION_TIMEOUT = 10000;

  private readonly HEARTBEAT_INTERVAL = 20000;

  onBrowserCommand(handler: (command: BrowserCommand) => void): void {
    this.browserCommandHandler = handler;
  }

  keepAlive(enabled: boolean): void {
    this.keepAliveEnabled = enabled;
    if (enabled) {
      this.clearIdleTimer();
      this.startHeartbeat();
      return;
    }
    this.stopHeartbeat();
  }

  async connect(port: number): Promise<boolean> {
    return this.ensureConnection(port);
  }

  async acquire(port: number, statusCallback?: StatusCallback): Promise<ReconnectingWebSocket> {
    this.clearIdleTimer();
    const connected = await this.ensureConnection(port, statusCallback);
    if (!connected || !this.socket) throw new Error('Connection timeout');
    return this.socket;
  }

  release(): void {
    if (this.connected) {
      this.startIdleTimer();
      return;
    }
    this.disconnect();
  }

  async sendBrowserResult(result: BrowserResult, port: number): Promise<void> {
    await this.sendProtocolMessage(PointerMessageType.BROWSER_RESULT, result, port);
  }

  async sendBrowserEvent(event: BrowserEvent, port: number): Promise<void> {
    await this.sendProtocolMessage(PointerMessageType.BROWSER_EVENT, event, port);
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  disconnect(): void {
    this.keepAliveEnabled = false;
    this.stopHeartbeat();
    this.resetSocket();
    logger.debug('🔌 WS client disconnected');
  }

  private resetSocket(): void {
    this.clearIdleTimer();
    this.connectionAttempt?.cancel();
    this.connectionAttempt = null;
    this.socket?.close();
    this.socket = null;
  }

  private handlePortChange(port: number, statusCallback?: StatusCallback): boolean {
    if (!port || port <= 0 || port > 65535) {
      statusCallback?.(ConnectionStatus.ERROR, 'Invalid port number');
      return false;
    }
    if (this.currentPort === null) {
      this.currentPort = port;
      return true;
    }
    if (this.currentPort !== port) {
      logger.info(`Port changed from ${this.currentPort} to ${port}, reconnecting...`);
      this.resetSocket();
      this.currentPort = port;
    }
    return true;
  }

  private async ensureConnection(
    port: number,
    statusCallback?: StatusCallback,
  ): Promise<boolean> {
    if (!this.handlePortChange(port, statusCallback)) return false;
    if (this.connected) {
      statusCallback?.(ConnectionStatus.CONNECTED);
      return true;
    }
    statusCallback?.(ConnectionStatus.CONNECTING);
    let attempt = this.connectionAttempt;
    if (attempt?.port !== port) {
      let socket = this.socket?.readyState === WebSocket.CONNECTING ? this.socket : null;
      if (socket === null) {
        this.resetSocket();
        socket = new ReconnectingWebSocket(`ws://127.0.0.1:${port}/ws`, [], {
          maxReconnectionDelay: 10000,
          minReconnectionDelay: 1000,
          reconnectionDelayGrowFactor: 1.5,
          connectionTimeout: this.CONNECTION_TIMEOUT,
          maxRetries: 10,
        });
        this.socket = socket;
        this.setupHandlers(socket);
      }
      attempt = this.createConnectionAttempt(port, socket);
      this.connectionAttempt = attempt;
    }
    const connected = await attempt.promise;
    if (this.connectionAttempt === attempt) this.connectionAttempt = null;
    if (!connected) {
      statusCallback?.(ConnectionStatus.ERROR, 'Connection timeout');
      if (this.socket === attempt.socket) this.resetSocket();
      return false;
    }
    statusCallback?.(ConnectionStatus.CONNECTED);
    return true;
  }

  private createConnectionAttempt(
    port: number,
    socket: ReconnectingWebSocket,
  ): ConnectionAttempt {
    let cancel = (): void => {};
    const promise = new Promise<boolean>((resolve) => {
      if (socket.readyState === WebSocket.OPEN) {
        resolve(true);
        return;
      }
      const listeners: ConnectionListeners = {};
      let timeout: ReturnType<typeof setTimeout>;
      const finish = (connected: boolean): void => {
        clearTimeout(timeout);
        removeConnectionListeners(socket, listeners);
        resolve(connected);
      };
      timeout = setTimeout(() => {
        finish(false);
      }, this.CONNECTION_TIMEOUT);
      cancel = () => { finish(false); };
      listeners.open = () => { finish(true); };
      socket.addEventListener('open', listeners.open);
    });
    return {
      port,
      socket,
      promise,
      cancel,
    };
  }

  private setupHandlers(socket: ReconnectingWebSocket): void {
    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      logger.info('✅ WebSocket connected');
      socket.send(protocolMessage(PointerMessageType.EXTENSION_HELLO, {}));
    });
    socket.addEventListener('close', () => { logger.info('WebSocket closed'); });
    socket.addEventListener('error', (error) => { logger.error('WebSocket error:', error); });
    socket.addEventListener('message', (event) => {
      if (this.socket !== socket) return;
      logger.debug('Received:', event.data);
      const command = parseBrowserCommand(event.data);
      if (command === null) return;
      socket.send(protocolMessage(PointerMessageType.BROWSER_ACK, {
        requestId: command.requestId,
        accepted: true,
      }));
      this.browserCommandHandler?.(command);
    });
  }

  private startIdleTimer(): void {
    if (this.keepAliveEnabled) return;
    this.clearIdleTimer();
    this.idleTimeout = setTimeout(() => {
      this.disconnect();
      logger.info('🔌 Connection idle, disconnecting');
    }, this.IDLE_DURATION);
  }

  private clearIdleTimer(): void {
    if (!this.idleTimeout) return;
    clearTimeout(this.idleTimeout);
    this.idleTimeout = null;
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      if (!this.connected) return;
      this.socket?.send(protocolMessage(PointerMessageType.PING, {}));
    }, this.HEARTBEAT_INTERVAL);
  }

  private stopHeartbeat(): void {
    if (!this.heartbeatTimer) return;
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private async sendProtocolMessage(
    type: PointerMessageType.BROWSER_RESULT | PointerMessageType.BROWSER_EVENT,
    data: BrowserResult | BrowserEvent,
    port: number,
  ): Promise<void> {
    const socket = await this.acquire(port);
    try {
      socket.send(protocolMessage(type, data));
    } finally {
      this.release();
    }
  }
}
