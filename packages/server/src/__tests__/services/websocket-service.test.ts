import WebSocket from 'ws';
import { PointerMessageType } from '@dom-pointer-mcp/shared/types';
import {
  connect, expectRejected, nextClose, nextMessage, sendMessage, startFixture,
  STORE_EXTENSION_ID, UNPACKED_EXTENSION_ID,
} from './websocket-test-helpers';

describe('WebSocketService portable routing', () => {
  it('accepts only CLI and the two committed extension identities', async () => {
    // Given a listening WebSocket service
    const fixture = await startFixture();

    // When allowed and arbitrary origins connect
    const cli = await connect(fixture.url);
    const store = await connect(fixture.url, STORE_EXTENSION_ID);
    const storeClosed = nextClose(store);
    const unpacked = await connect(fixture.url, UNPACKED_EXTENSION_ID);
    const arbitrary = new WebSocket(fixture.url, {
      origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
    });

    // Then only exact committed identities connect as extensions
    await expectRejected(arbitrary);
    await storeClosed;
    expect(cli.readyState).toBe(WebSocket.OPEN);
    expect(store.readyState).toBe(WebSocket.CLOSED);
    expect(unpacked.readyState).toBe(WebSocket.OPEN);
    await fixture.stop();
  });

  it('routes ACK and result only to the CLI that owns the requestId', async () => {
    // Given one authenticated extension and two CLI clients
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const firstCli = await connect(fixture.url);
    const secondCli = await connect(fixture.url);

    // When the first CLI sends a command and the extension replies
    const forwarded = nextMessage(extension);
    sendMessage(firstCli, PointerMessageType.BROWSER_CMD, {
      requestId: 'request-1', action: 'tabs',
    });
    expect((await forwarded).data.requestId).toBe('request-1');
    const ack = nextMessage(firstCli);
    sendMessage(extension, PointerMessageType.BROWSER_ACK, {
      requestId: 'request-1', accepted: true,
    });
    expect((await ack).type).toBe(PointerMessageType.BROWSER_ACK);
    const result = nextMessage(firstCli);
    sendMessage(extension, PointerMessageType.BROWSER_RESULT, {
      requestId: 'request-1', success: true, result: { tabs: [] },
    });

    // Then the request completes without notifying an unrelated CLI
    expect((await result).data.requestId).toBe('request-1');
    expect(secondCli.bufferedAmount).toBe(0);
    await fixture.stop();
  });

  it('does not broadcast uncorrelated browser events to CLI clients', async () => {
    // Given an extension and CLI with a pending command
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const cli = await connect(fixture.url);
    const forwarded = nextMessage(extension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: 'event-check', action: 'tabs' });
    await forwarded;

    // When the extension emits a browser event
    sendMessage(extension, PointerMessageType.BROWSER_EVENT, {
      tabId: 7, kind: 'network', entry: { reqId: 'network-1' },
    });
    const received = nextMessage(cli);
    sendMessage(extension, PointerMessageType.BROWSER_RESULT, {
      requestId: 'event-check', success: true, result: null,
    });

    // Then its next message is only the correlated result
    expect((await received).type).toBe(PointerMessageType.BROWSER_RESULT);
    await fixture.stop();
  });
});
