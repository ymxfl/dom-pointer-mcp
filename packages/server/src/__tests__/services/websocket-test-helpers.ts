import { createServer, type Server } from 'http';
import WebSocket, { type RawData } from 'ws';
import WebSocketService from '../../services/websocket-service';

export {
  STORE_EXTENSION_ID,
  UNPACKED_EXTENSION_ID,
} from '../../services/extension-identity';

export type WireMessage = {
  readonly type: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly timestamp: number;
};

export type ServiceFixture = {
  readonly server: Server;
  readonly service: WebSocketService;
  readonly url: string;
  readonly stop: () => Promise<void>;
};

export async function startFixture(): Promise<ServiceFixture> {
  const server = createServer();
  const service = new WebSocketService(server);
  service.start();
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected IP address');
  return {
    server,
    service,
    url: `ws://127.0.0.1:${address.port}/ws`,
    stop: async () => {
      await service.stop();
      await new Promise<void>((resolve) => { server.close(() => resolve()); });
    },
  };
}

export async function connect(url: string, extensionId?: string): Promise<WebSocket> {
  const socket = extensionId === undefined
    ? new WebSocket(url)
    : new WebSocket(url, { origin: `chrome-extension://${extensionId}` });
  await new Promise<void>((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  return socket;
}

export function nextMessage(socket: WebSocket): Promise<WireMessage> {
  return new Promise((resolve) => {
    socket.once('message', (data: RawData) => resolve(JSON.parse(data.toString())));
  });
}

export function nextMessages(socket: WebSocket, count: number): Promise<readonly WireMessage[]> {
  return new Promise((resolve) => {
    const messages: WireMessage[] = [];
    const handler = (data: RawData): void => {
      messages.push(JSON.parse(data.toString()));
      if (messages.length !== count) return;
      socket.off('message', handler);
      resolve(messages);
    };
    socket.on('message', handler);
  });
}

export function nextClose(socket: WebSocket): Promise<{ readonly code: number }> {
  return new Promise((resolve) => {
    socket.once('close', (code) => resolve({ code }));
  });
}

export function sendMessage(
  socket: WebSocket,
  type: string,
  data: Readonly<Record<string, unknown>> = {},
): void {
  socket.send(JSON.stringify({ type, data, timestamp: Date.now() }));
}

export async function expectRejected(socket: WebSocket): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    socket.once('unexpected-response', () => resolve());
    socket.once('open', () => reject(new Error('Expected connection rejection')));
    socket.once('error', () => resolve());
  });
}
