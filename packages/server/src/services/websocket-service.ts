import type { IncomingMessage, Server as HttpServer } from 'http';
import WebSocket, { WebSocketServer, type RawData } from 'ws';
import { PointerMessageType } from '@dom-pointer-mcp/shared/types';
import logger from '../logger';
import { isAllowedExtensionOrigin } from './extension-identity';

const MAX_PAYLOAD_BYTES = 32 * 1024 * 1024;
const MAX_CONNECTIONS = 32;
const MAX_PENDING_COMMANDS = 128;
const MAX_CLIENT_PENDING_COMMANDS = 16;
const MIN_COMMAND_TIMEOUT_MS = 250;
const MAX_COMMAND_TIMEOUT_MS = 120_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 5_000;
const SERVER_TIMEOUT_GRACE_MS = 1_000;
const MAX_REQUEST_ID_LENGTH = 128;

const EXTENSION_MESSAGE_TYPES = new Set<string>([
  PointerMessageType.LEGACY_ELEMENT_SELECTED,
  PointerMessageType.DOM_ELEMENT_POINTED,
  PointerMessageType.SELECTION_SENT,
  PointerMessageType.HISTORY_LIST_REQUEST,
  PointerMessageType.HISTORY_GET_REQUEST,
  PointerMessageType.HISTORY_CLEAR_REQUEST,
  PointerMessageType.EXTENSION_HELLO,
  PointerMessageType.PING,
  PointerMessageType.BROWSER_ACK,
  PointerMessageType.BROWSER_RESULT,
  PointerMessageType.BROWSER_EVENT,
]);

type ClientRole = 'cli' | 'extension';

type WireMessage = {
  readonly type: string;
  readonly data: unknown;
  readonly timestamp: number;
};

type PendingCommand = {
  readonly socket: WebSocket;
  readonly timer: ReturnType<typeof setTimeout>;
};

type MessageResponder = (type: string, data: unknown) => void;
type MessageHandler = (
  type: string,
  data: unknown,
  respond: MessageResponder,
) => void | Promise<void>;

function originOf(request: IncomingMessage): string | undefined {
  const header = request.headers.origin;
  return Array.isArray(header) ? header[0] : header;
}

function roleOf(request: IncomingMessage): ClientRole | null {
  const origin = originOf(request);
  if (origin === undefined) return 'cli';
  return isAllowedExtensionOrigin(origin) ? 'extension' : null;
}

function parseMessage(data: RawData): WireMessage | null {
  const parsed: unknown = JSON.parse(data.toString());
  if (typeof parsed !== 'object' || parsed === null) return null;
  if (!('type' in parsed) || typeof parsed.type !== 'string') return null;
  if (!('timestamp' in parsed) || typeof parsed.timestamp !== 'number') return null;
  return {
    type: parsed.type,
    data: 'data' in parsed ? parsed.data : undefined,
    timestamp: parsed.timestamp,
  };
}

function requestIdOf(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || !('requestId' in data)) return null;
  const { requestId } = data;
  if (typeof requestId !== 'string') return null;
  return requestId.length > 0 && requestId.length <= MAX_REQUEST_ID_LENGTH ? requestId : null;
}

function commandTimeoutOf(data: unknown): number {
  if (typeof data !== 'object' || data === null || !('timeoutMs' in data)) {
    return DEFAULT_COMMAND_TIMEOUT_MS;
  }
  const { timeoutMs } = data;
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs)) return DEFAULT_COMMAND_TIMEOUT_MS;
  return Math.min(MAX_COMMAND_TIMEOUT_MS, Math.max(MIN_COMMAND_TIMEOUT_MS, timeoutMs));
}

export default class WebSocketService {
  private webSocketServer: WebSocketServer | null = null;

  private messageHandler: MessageHandler | null = null;

  private extensionSocket: WebSocket | null = null;

  private readonly pendingCommands = new Map<string, PendingCommand>();

  constructor(private readonly server: HttpServer) {}

  public registerMessageHandler(handler: MessageHandler): void {
    this.messageHandler = handler;
  }

  public hasExtension(): boolean {
    return this.extensionSocket?.readyState === WebSocket.OPEN;
  }

  public start(): void {
    const webSocketServer = new WebSocketServer({
      server: this.server,
      path: '/ws',
      maxPayload: MAX_PAYLOAD_BYTES,
      verifyClient: (info: { readonly req: IncomingMessage }) => (
        roleOf(info.req) !== null && webSocketServer.clients.size < MAX_CONNECTIONS
      ),
    });
    this.webSocketServer = webSocketServer;
    webSocketServer.on('connection', (socket, request) => {
      const role = roleOf(request);
      if (role !== null) this.handleConnection(socket, role);
    });
  }

  private handleConnection(socket: WebSocket, role: ClientRole): void {
    if (role === 'extension') this.replaceExtension(socket);
    logger.info('DOM Pointer WebSocket client connected');
    socket.on('message', async (data) => { await this.handleMessage(socket, role, data); });
    socket.on('close', () => this.handleClose(socket, role));
    socket.on('error', (error) => logger.warn('WebSocket client error:', error));
  }

  private replaceExtension(socket: WebSocket): void {
    const previous = this.extensionSocket;
    if (previous !== null && previous.readyState === WebSocket.OPEN) {
      this.failAllPending('extension-replaced');
      previous.close(1008, 'extension-replaced');
    }
    this.extensionSocket = socket;
  }

  private send(socket: WebSocket, type: string, data: unknown): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type, data, timestamp: Date.now() }));
  }

  private closePolicyViolation(socket: WebSocket): void {
    socket.close(1008, 'role-violation');
  }

  private async handleMessage(socket: WebSocket, role: ClientRole, data: RawData): Promise<void> {
    try {
      const message = parseMessage(data);
      if (message === null) return;
      if (role === 'cli') {
        if (message.type !== PointerMessageType.BROWSER_CMD) {
          this.closePolicyViolation(socket);
          return;
        }
        this.forwardCommand(socket, message.data);
        return;
      }
      if (this.extensionSocket !== socket) {
        this.closePolicyViolation(socket);
        return;
      }
      if (!EXTENSION_MESSAGE_TYPES.has(message.type)
        || message.type === PointerMessageType.BROWSER_CMD) {
        this.closePolicyViolation(socket);
        return;
      }
      if (message.type === PointerMessageType.BROWSER_ACK
        || message.type === PointerMessageType.BROWSER_RESULT) {
        this.forwardCorrelatedReply(message.type, message.data);
        return;
      }
      if (message.type === PointerMessageType.EXTENSION_HELLO
        || message.type === PointerMessageType.PING
        || message.type === PointerMessageType.BROWSER_EVENT) return;
      if (this.messageHandler !== null) {
        await this.messageHandler(
          message.type,
          message.data,
          (type, responseData) => this.send(socket, type, responseData),
        );
      }
    } catch (error) {
      logger.error('WebSocket message handling failed:', error);
    }
  }

  private forwardCommand(socket: WebSocket, data: unknown): void {
    const requestId = requestIdOf(data);
    if (requestId === null) {
      this.closePolicyViolation(socket);
      return;
    }
    if (this.pendingCommands.has(requestId)) {
      this.closePolicyViolation(socket);
      return;
    }
    if (!this.hasExtension()) {
      this.sendFailure(socket, requestId, 'extension-not-connected');
      return;
    }
    const clientPending = [...this.pendingCommands.values()]
      .filter((pending) => pending.socket === socket).length;
    if (clientPending >= MAX_CLIENT_PENDING_COMMANDS) {
      this.sendFailure(socket, requestId, 'too-many-client-pending-requests');
      return;
    }
    if (this.pendingCommands.size >= MAX_PENDING_COMMANDS) {
      this.sendFailure(socket, requestId, 'too-many-pending-requests');
      return;
    }
    const timer = setTimeout(() => {
      this.pendingCommands.delete(requestId);
      this.sendFailure(socket, requestId, 'command-timeout');
    }, commandTimeoutOf(data) + SERVER_TIMEOUT_GRACE_MS);
    this.pendingCommands.set(requestId, { socket, timer });
    const extension = this.extensionSocket;
    if (extension !== null) this.send(extension, PointerMessageType.BROWSER_CMD, data);
  }

  private sendFailure(socket: WebSocket, requestId: string, error: string): void {
    this.send(socket, PointerMessageType.BROWSER_RESULT, { requestId, success: false, error });
  }

  private forwardCorrelatedReply(type: string, data: unknown): void {
    const requestId = requestIdOf(data);
    if (requestId === null) return;
    const pending = this.pendingCommands.get(requestId);
    if (pending === undefined) return;
    this.send(pending.socket, type, data);
    if (type === PointerMessageType.BROWSER_RESULT) this.clearPending(requestId, pending);
  }

  private clearPending(requestId: string, pending: PendingCommand): void {
    clearTimeout(pending.timer);
    this.pendingCommands.delete(requestId);
  }

  private failAllPending(error: string): void {
    this.pendingCommands.forEach((pending, requestId) => {
      clearTimeout(pending.timer);
      this.sendFailure(pending.socket, requestId, error);
    });
    this.pendingCommands.clear();
  }

  private handleClose(socket: WebSocket, role: ClientRole): void {
    if (role === 'extension' && this.extensionSocket === socket) {
      this.extensionSocket = null;
      this.failAllPending('extension-disconnected');
    }
    this.pendingCommands.forEach((pending, requestId) => {
      if (pending.socket === socket) this.clearPending(requestId, pending);
    });
    logger.info('DOM Pointer WebSocket client disconnected');
  }

  public async stop(): Promise<void> {
    const server = this.webSocketServer;
    if (server === null) return;
    this.pendingCommands.forEach((pending) => clearTimeout(pending.timer));
    this.pendingCommands.clear();
    server.clients.forEach((socket) => socket.terminate());
    await new Promise<void>((resolve) => { server.close(() => resolve()); });
    this.webSocketServer = null;
    this.extensionSocket = null;
  }
}
