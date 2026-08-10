import { PointerMessageType } from '@dom-pointer-mcp/shared/types';
import ReconnectingWebSocket from 'reconnecting-websocket';
import { ElementSenderService } from '../../services/element-sender-service';

type SocketListener = (event?: MessageEvent) => void;
type SocketDouble = {
  readyState: number;
  readonly send: jest.Mock;
  readonly close: jest.Mock;
  readonly listeners: Record<string, SocketListener[]>;
  readonly addEventListener: (type: string, listener: SocketListener) => void;
  readonly removeEventListener: (type: string, listener: SocketListener) => void;
  readonly emit: (type: string, event?: MessageEvent) => void;
};

const sockets: SocketDouble[] = [];

jest.mock('reconnecting-websocket', () => jest.fn().mockImplementation(() => {
  const socket: SocketDouble = {
    readyState: 0,
    send: jest.fn(),
    close: jest.fn(),
    listeners: {},
    addEventListener(type, listener) {
      const listeners = this.listeners[type] ?? [];
      listeners.push(listener);
      this.listeners[type] = listeners;
    },
    removeEventListener(type, listener) {
      this.listeners[type] = (this.listeners[type] ?? []).filter((item) => item !== listener);
    },
    emit(type, event) {
      (this.listeners[type] ?? []).forEach((listener) => listener(event));
    },
  };
  sockets.push(socket);
  return socket;
}));

async function connectService(service: ElementSenderService): Promise<SocketDouble> {
  const connecting = service.connect(17007);
  await Promise.resolve();
  const socket = sockets[0];
  if (!socket) throw new Error('socket was not created');
  socket.readyState = WebSocket.OPEN;
  socket.emit('open');
  await connecting;
  return socket;
}

describe('portable browser WebSocket protocol', () => {
  beforeEach(() => {
    sockets.length = 0;
    jest.useFakeTimers();
    jest.mocked(ReconnectingWebSocket).mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('connects to the daemon path and identifies the extension', async () => {
    // Given a newly created sender
    const service = new ElementSenderService();

    // When it connects to the daemon
    const socket = await connectService(service);

    // Then it uses /ws and sends extension-hello first
    expect(ReconnectingWebSocket).toHaveBeenCalledWith(
      'ws://127.0.0.1:17007/ws',
      [],
      expect.any(Object),
    );
    expect(JSON.parse(socket.send.mock.calls[0][0])).toMatchObject({
      type: PointerMessageType.EXTENSION_HELLO,
      data: {},
    });
  });

  it('shares one connection attempt between concurrent connect and acquire work', async () => {
    // Given one sender with a socket still connecting
    const service = new ElementSenderService();

    // When automation connect and a history request start together
    const connecting = service.connect(17007);
    const history = service.listHistory(17007);
    await Promise.resolve();

    // Then only one socket is created for that port
    expect(sockets).toHaveLength(1);
    const socket = sockets[0];
    if (!socket) throw new Error('socket was not created');
    socket.readyState = WebSocket.OPEN;
    socket.emit('open');
    await connecting;
    await Promise.resolve();
    const request = JSON.parse(String(socket.send.mock.calls[1]?.[0]));
    socket.emit('message', new MessageEvent('message', {
      data: JSON.stringify({
        type: PointerMessageType.HISTORY_LIST_RESPONSE,
        data: { requestId: request.data.requestId, selections: [] },
        timestamp: Date.now(),
      }),
    }));
    await history;
  });

  it('reuses the current socket while it automatically reconnects', async () => {
    // Given a connected socket enters its transient reconnecting state
    const service = new ElementSenderService();
    const socket = await connectService(service);
    socket.readyState = WebSocket.CONNECTING;
    socket.emit('close');

    // When concurrent same-port callers need the connection again
    const firstConnection = service.connect(17007);
    const secondConnection = service.connect(17007);
    await Promise.resolve();

    // Then they await the existing RWS instance instead of replacing it
    expect(sockets).toHaveLength(1);
    socket.readyState = WebSocket.OPEN;
    socket.emit('open');
    await expect(Promise.all([
      firstConnection,
      secondConnection,
    ])).resolves.toEqual([true, true]);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('disconnects an in-flight socket and cancels its connection timer', async () => {
    // Given a connection attempt that has not opened
    const service = new ElementSenderService();
    const connecting = service.connect(17007);
    await Promise.resolve();
    const socket = sockets[0];
    if (!socket) throw new Error('socket was not created');

    // When the service is explicitly disconnected
    service.disconnect();

    // Then the socket closes and the attempt settles without pending timers
    expect(socket.close).toHaveBeenCalledTimes(1);
    await expect(connecting).resolves.toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('closes the old attempt and creates one socket for the new port', async () => {
    // Given a connection is still opening on the old port
    const service = new ElementSenderService();
    const oldConnection = service.connect(17007);
    await Promise.resolve();
    const oldSocket = sockets[0];
    if (!oldSocket) throw new Error('old socket was not created');

    // When the configured port changes and concurrent callers reconnect
    const firstNewConnection = service.connect(17008);
    const secondNewConnection = service.connect(17008);
    await Promise.resolve();

    // Then the old attempt is cancelled and the new port has one socket
    expect(oldSocket.close).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(2);
    const newSocket = sockets[1];
    if (!newSocket) throw new Error('new socket was not created');
    newSocket.readyState = WebSocket.OPEN;
    newSocket.emit('open');
    await expect(oldConnection).resolves.toBe(false);
    await expect(Promise.all([
      firstNewConnection,
      secondNewConnection,
    ])).resolves.toEqual([true, true]);
  });

  it('disconnects an open socket and clears heartbeat and idle timers', async () => {
    // Given an open keep-alive connection
    const service = new ElementSenderService();
    service.keepAlive(true);
    const socket = await connectService(service);

    // When it is explicitly disconnected
    service.disconnect();

    // Then the socket and all service timers are gone
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('acknowledges a valid command before invoking its handler', async () => {
    // Given a connected sender with an automation handler
    const service = new ElementSenderService();
    const observations: number[] = [];
    service.onBrowserCommand(() => {
      observations.push(sockets[0]?.send.mock.calls.length ?? -1);
    });
    const socket = await connectService(service);

    // When a valid command arrives
    socket.emit('message', new MessageEvent('message', {
      data: JSON.stringify({
        type: PointerMessageType.BROWSER_CMD,
        data: { requestId: 'req-1', action: 'navigate', args: { url: 'https://example.com' } },
        timestamp: 1,
      }),
    }));

    // Then ACK is already on the wire before execution starts
    expect(observations).toEqual([2]);
    expect(JSON.parse(socket.send.mock.calls[1][0])).toMatchObject({
      type: PointerMessageType.BROWSER_ACK,
      data: { requestId: 'req-1', accepted: true },
    });
  });

  it('sends correlated results and MV3 heartbeat traffic', async () => {
    // Given a connected sender kept alive for browser automation
    const service = new ElementSenderService();
    service.keepAlive(true);
    const socket = await connectService(service);

    // When a command result is sent and the heartbeat interval elapses
    await service.sendBrowserResult(
      { requestId: 'req-result', success: true, result: { value: 1 } },
      17007,
    );
    jest.advanceTimersByTime(20_000);

    // Then result correlation and ping messages share the live socket
    expect(JSON.parse(socket.send.mock.calls[1][0])).toMatchObject({
      type: PointerMessageType.BROWSER_RESULT,
      data: { requestId: 'req-result', success: true },
    });
    expect(JSON.parse(socket.send.mock.calls[2][0])).toMatchObject({
      type: PointerMessageType.PING,
      data: {},
    });
  });
});
