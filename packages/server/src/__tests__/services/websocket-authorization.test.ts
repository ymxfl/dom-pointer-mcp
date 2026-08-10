import WebSocket from 'ws';
import { PointerMessageType } from '@dom-pointer-mcp/shared/types';
import {
  connect, expectRejected, nextClose, sendMessage, startFixture, STORE_EXTENSION_ID,
} from './websocket-test-helpers';

jest.setTimeout(30_000);

describe('WebSocket role authorization', () => {
  it('does not let extension-hello promote a no-origin CLI', async () => {
    // Given a no-origin CLI connection
    const fixture = await startFixture();
    const cli = await connect(fixture.url);

    // When it claims extension identity and sends extension-only data
    sendMessage(cli, PointerMessageType.EXTENSION_HELLO);
    const closed = nextClose(cli);
    sendMessage(cli, PointerMessageType.SELECTION_SENT, { requestId: 'forged-selection' });

    // Then the fixed CLI role is rejected with a policy close
    await expect(closed).resolves.toEqual({ code: 1008 });
    expect(fixture.service.hasExtension()).toBe(false);
    await fixture.stop();
  });

  it.each([
    PointerMessageType.BROWSER_ACK,
    PointerMessageType.BROWSER_RESULT,
    PointerMessageType.BROWSER_EVENT,
  ])('closes a CLI that forges extension message %s', async (messageType) => {
    // Given a no-origin CLI connection
    const fixture = await startFixture();
    const cli = await connect(fixture.url);

    // When it sends an extension-only browser message
    const closed = nextClose(cli);
    sendMessage(cli, messageType, { requestId: 'forged' });

    // Then the role violation closes with policy status
    await expect(closed).resolves.toEqual({ code: 1008 });
    await fixture.stop();
  });

  it('closes an extension that sends a CLI-only browser command', async () => {
    // Given an authenticated extension connection
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);

    // When it sends a browser command
    const closed = nextClose(extension);
    sendMessage(extension, PointerMessageType.BROWSER_CMD, {
      requestId: 'forged-command', action: 'tabs',
    });

    // Then the role violation closes with policy status
    await expect(closed).resolves.toEqual({ code: 1008 });
    await fixture.stop();
  });

  it('rejects a 33rd concurrent connection', async () => {
    // Given the maximum 32 connected CLI clients
    const fixture = await startFixture();
    const clients = await Promise.all(Array.from({ length: 32 }, () => connect(fixture.url)));

    // When one more client connects
    const overflow = new WebSocket(fixture.url);

    // Then the upgrade is rejected
    await expectRejected(overflow);
    expect(clients.every((client) => client.readyState === WebSocket.OPEN)).toBe(true);
    await fixture.stop();
  });

  it('closes a connection that exceeds the 32 MiB payload limit', async () => {
    // Given a connected CLI
    const fixture = await startFixture();
    const cli = await connect(fixture.url);

    // When it sends a payload larger than the protocol limit
    const closed = nextClose(cli);
    cli.send('x'.repeat((32 * 1024 * 1024) + 1));

    // Then the server closes it as too large
    await expect(closed).resolves.toEqual({ code: 1009 });
    await fixture.stop();
  });
});
