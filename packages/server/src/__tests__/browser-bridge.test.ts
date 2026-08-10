import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import {
  createBrowserBridge,
  type BrowserSocket,
  type BrowserSocketFactory,
} from '../browser/browser-bridge';

class FakeSocket extends EventTarget implements BrowserSocket {
  public readonly sent: string[] = [];

  public close(): void {}

  public send(data: string): void {
    this.sent.push(data);
  }

  public open(): void {
    this.dispatchEvent(new Event('open'));
  }

  public fail(): void {
    this.dispatchEvent(new Event('error'));
  }

  public message(data: unknown): void {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) }));
  }
}

const tabsCommand: BrowserCommand = { requestId: 'req-1', action: 'tabs' };
const retryableCommands: readonly BrowserCommand[] = [
  { requestId: 'tabs-retry', action: 'tabs', timeoutMs: 2000 },
  {
    requestId: 'content-retry', action: 'content', args: {}, timeoutMs: 2000,
  },
  {
    requestId: 'waitfor-retry',
    action: 'waitfor',
    args: { selector: '#ready' },
    timeoutMs: 2000,
  },
];

describe('native browser WebSocket bridge', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('correlates ACK and result for the request id', async () => {
    // Given
    const socket = new FakeSocket();
    const bridge = createBrowserBridge({
      ensureDaemon: async () => undefined,
      readPort: async () => 18007,
      createSocket: () => socket,
      retryDelaysMs: [],
    });

    // When
    const pending = bridge.send(tabsCommand);
    await jest.advanceTimersByTimeAsync(0);
    socket.open();
    socket.message({ type: 'browser-ack', data: { requestId: 'other', accepted: true }, timestamp: 1 });
    socket.message({ type: 'browser-ack', data: { requestId: 'req-1', accepted: true }, timestamp: 2 });
    socket.message({ type: 'browser-result', data: { requestId: 'req-1', success: true, result: ['tab'] }, timestamp: 3 });

    // Then
    await expect(pending).resolves.toEqual(['tab']);
    expect(socket.sent[0]).toContain('browser-cmd');
  });

  it('retries bridge and extension unavailability within the total budget', async () => {
    // Given
    const first = new FakeSocket();
    const second = new FakeSocket();
    const third = new FakeSocket();
    const sockets = [first, second, third];
    const factory: BrowserSocketFactory = () => {
      const socket = sockets.shift();
      if (socket === undefined) throw new Error('missing fake socket');
      return socket;
    };
    const bridge = createBrowserBridge({
      ensureDaemon: async () => undefined,
      readPort: async () => 17007,
      createSocket: factory,
      retryDelaysMs: [100, 150],
      totalBudgetBaseMs: 3000,
    });

    // When
    const pending = bridge.send(tabsCommand);
    await jest.advanceTimersByTimeAsync(0);
    first.fail();
    await jest.advanceTimersByTimeAsync(100);
    second.open();
    second.message({
      type: 'browser-result',
      data: { requestId: 'req-1', success: false, error: 'extension-not-connected' },
      timestamp: 1,
    });
    await jest.advanceTimersByTimeAsync(150);
    third.open();
    third.message({ type: 'browser-ack', data: { requestId: 'req-1', accepted: true }, timestamp: 2 });
    third.message({ type: 'browser-result', data: { requestId: 'req-1', success: true, result: 3 }, timestamp: 3 });

    // Then
    await expect(pending).resolves.toBe(3);
  });

  it.each(retryableCommands)(
    'retries safe $action with the same request id after its pre-ACK timeout',
    async (command) => {
      // Given
      const first = new FakeSocket();
      const second = new FakeSocket();
      const sockets = [first, second];
      const bridge = createBrowserBridge({
        ensureDaemon: async () => undefined,
        readPort: async () => 17007,
        createSocket: () => {
          const socket = sockets.shift();
          if (socket === undefined) throw new Error('missing fake socket');
          return socket;
        },
        retryDelaysMs: [100],
      });

      // When
      const pending = bridge.send(command);
      await jest.advanceTimersByTimeAsync(0);
      first.open();
      await jest.advanceTimersByTimeAsync(1600);
      second.open();
      second.message({ type: 'browser-ack', data: { requestId: command.requestId, accepted: true }, timestamp: 2 });
      second.message({ type: 'browser-result', data: { requestId: command.requestId, success: true, result: [] }, timestamp: 3 });

      // Then
      await expect(pending).resolves.toEqual([]);
      expect(first.sent[0]).toContain(`"requestId":"${command.requestId}"`);
      expect(second.sent[0]).toContain(`"requestId":"${command.requestId}"`);
    },
  );

  it('attempts evaluate once after its pre-ACK timeout', async () => {
    // Given
    const sockets: FakeSocket[] = [];
    const bridge = createBrowserBridge({
      ensureDaemon: async () => undefined,
      readPort: async () => 17007,
      createSocket: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      retryDelaysMs: [100],
    });

    // When
    const pending = bridge.send({
      requestId: 'evaluate-1',
      action: 'evaluate',
      args: { expression: 'document.title' },
      timeoutMs: 2000,
    });
    const rejection = expect(pending).rejects.toThrow('Browser command timed out');
    await jest.advanceTimersByTimeAsync(0);
    sockets[0]?.open();
    await jest.advanceTimersByTimeAsync(4000);

    // Then
    await rejection;
    expect(sockets).toHaveLength(1);
    expect(sockets[0]?.sent).toHaveLength(1);
  });

  it.each([
    { requestId: 'run-1', action: 'run', args: { code: 'return 1' } },
    { requestId: 'click-1', action: 'click', args: { selector: '#save' } },
  ] satisfies readonly BrowserCommand[])(
    'does not retry $action when the bridge fails before ACK',
    async (command) => {
      // Given
      const sockets: FakeSocket[] = [];
      const bridge = createBrowserBridge({
        ensureDaemon: async () => undefined,
        readPort: async () => 17007,
        createSocket: () => {
          const socket = new FakeSocket();
          sockets.push(socket);
          return socket;
        },
        retryDelaysMs: [100],
      });

      // When
      const pending = bridge.send(command);
      const rejection = expect(pending).rejects.toThrow('DOM Pointer daemon is unreachable');
      await jest.advanceTimersByTimeAsync(0);
      sockets[0]?.fail();
      await jest.advanceTimersByTimeAsync(100);

      // Then
      await rejection;
      expect(sockets).toHaveLength(1);
    },
  );

  it('propagates daemon startup failures before creating a socket', async () => {
    // Given
    const createSocket = jest.fn(() => new FakeSocket());
    const bridge = createBrowserBridge({
      ensureDaemon: async () => { throw new Error('daemon start failed'); },
      createSocket,
    });

    // When / Then
    await expect(bridge.send({ requestId: 'tabs-1', action: 'tabs' }))
      .rejects.toThrow('daemon start failed');
    expect(createSocket).not.toHaveBeenCalled();
  });
});
