import { PointerMessageType } from '@dom-pointer-mcp/shared/types';
import {
  connect, nextClose, nextMessage, nextMessages, sendMessage, startFixture, STORE_EXTENSION_ID,
} from './websocket-test-helpers';

jest.setTimeout(30_000);

describe('WebSocket pending command resources', () => {
  it('closes a CLI that reuses a pending request ID', async () => {
    // Given an extension and a CLI with one pending request
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const cli = await connect(fixture.url);
    const forwarded = nextMessage(extension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: 'duplicate', action: 'tabs' });
    await forwarded;

    // When the pending ID is submitted again
    const closed = nextClose(cli);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: 'duplicate', action: 'tabs' });

    // Then the duplicate is rejected as a policy violation
    await expect(closed).resolves.toEqual({ code: 1008 });
    await fixture.stop();
  });

  it.each(['', 'x'.repeat(129)])('closes a CLI that submits invalid request ID %p', async (requestId) => {
    // Given a connected extension and CLI
    const fixture = await startFixture();
    await connect(fixture.url, STORE_EXTENSION_ID);
    const cli = await connect(fixture.url);

    // When an overlong ID is submitted
    const closed = nextClose(cli);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, {
      requestId, action: 'tabs',
    });

    // Then invalid correlation input is rejected as a policy violation
    await expect(closed).resolves.toEqual({ code: 1008 });
    await fixture.stop();
  });

  it('limits each CLI to 16 pending commands', async () => {
    // Given a CLI with 16 commands pending at the extension
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const cli = await connect(fixture.url);
    const forwards = nextMessages(extension, 16);
    Array.from({ length: 16 }, (_, index) => index).forEach((index) => {
      sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: `client-${index}`, action: 'tabs' });
    });
    await forwards;

    // When the same CLI submits a 17th command
    const rejected = nextMessage(cli);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: 'client-overflow', action: 'tabs' });

    // Then the excess command fails deterministically
    expect((await rejected).data.error).toBe('too-many-client-pending-requests');
    await fixture.stop();
  });

  it('limits all CLIs to 128 pending commands', async () => {
    // Given eight CLIs each owning the maximum 16 pending commands
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const clients = await Promise.all(Array.from({ length: 9 }, () => connect(fixture.url)));
    for (let clientIndex = 0; clientIndex < 8; clientIndex += 1) {
      const forwards = nextMessages(extension, 16);
      Array.from({ length: 16 }, (_, requestIndex) => requestIndex).forEach((requestIndex) => {
        sendMessage(clients[clientIndex], PointerMessageType.BROWSER_CMD, {
          requestId: `global-${clientIndex}-${requestIndex}`, action: 'tabs',
        });
      });
      await forwards;
    }

    // When another CLI submits the 129th command
    const rejected = nextMessage(clients[8]);
    sendMessage(clients[8], PointerMessageType.BROWSER_CMD, {
      requestId: 'global-overflow', action: 'tabs',
    });

    // Then the global excess command fails deterministically
    expect((await rejected).data.error).toBe('too-many-pending-requests');
    await fixture.stop();
  });

  it('times out pending commands and releases their request IDs', async () => {
    // Given a command using the minimum clamped timeout
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const cli = await connect(fixture.url);
    const startedAt = Date.now();
    const forwarded = nextMessage(extension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, {
      requestId: 'timeout-id', action: 'tabs', timeoutMs: 1,
    });
    await forwarded;

    // When the extension never returns a result
    const timedOut = await nextMessage(cli);

    // Then the server fails it and permits the released ID to be reused
    expect(timedOut.data.error).toBe('command-timeout');
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(1_100);
    expect(Date.now() - startedAt).toBeLessThan(3_000);
    const reused = nextMessage(extension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: 'timeout-id', action: 'tabs' });
    expect((await reused).data.requestId).toBe('timeout-id');
    await fixture.stop();
  });

  it('clears the old timer when a browser result completes a request', async () => {
    // Given a minimum-timeout command that completes immediately
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const cli = await connect(fixture.url);
    let forwarded = nextMessage(extension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, {
      requestId: 'result-cleanup', action: 'tabs', timeoutMs: 1,
    });
    await forwarded;
    let result = nextMessage(cli);
    sendMessage(extension, PointerMessageType.BROWSER_RESULT, {
      requestId: 'result-cleanup', success: true, result: null,
    });
    await result;

    // When the same ID starts a longer command past the old deadline
    forwarded = nextMessage(extension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, {
      requestId: 'result-cleanup', action: 'tabs', timeoutMs: 5_000,
    });
    await forwarded;
    result = nextMessage(cli);
    await new Promise<void>((resolve) => { setTimeout(resolve, 1_300); });
    sendMessage(extension, PointerMessageType.BROWSER_RESULT, {
      requestId: 'result-cleanup', success: true, result: null,
    });

    // Then no stale timeout interferes with the replacement request
    expect((await result).data.success).toBe(true);
    await fixture.stop();
  });

  it('clears a pending timer when its CLI disconnects', async () => {
    // Given a minimum-timeout command whose CLI disconnects
    const fixture = await startFixture();
    const extension = await connect(fixture.url, STORE_EXTENSION_ID);
    const firstCli = await connect(fixture.url);
    let forwarded = nextMessage(extension);
    sendMessage(firstCli, PointerMessageType.BROWSER_CMD, {
      requestId: 'close-cleanup', action: 'tabs', timeoutMs: 1,
    });
    await forwarded;
    const closed = nextClose(firstCli);
    firstCli.close();
    await closed;

    // When another CLI reuses the ID past the old deadline
    const secondCli = await connect(fixture.url);
    forwarded = nextMessage(extension);
    sendMessage(secondCli, PointerMessageType.BROWSER_CMD, {
      requestId: 'close-cleanup', action: 'tabs', timeoutMs: 5_000,
    });
    await forwarded;
    const result = nextMessage(secondCli);
    await new Promise<void>((resolve) => { setTimeout(resolve, 1_300); });
    sendMessage(extension, PointerMessageType.BROWSER_RESULT, {
      requestId: 'close-cleanup', success: true, result: null,
    });

    // Then no stale timeout interferes with the new owner
    expect((await result).data.success).toBe(true);
    await fixture.stop();
  });

  it('fails pending commands when the extension is replaced or disconnects', async () => {
    // Given a pending command on the current extension
    const fixture = await startFixture();
    const firstExtension = await connect(fixture.url, STORE_EXTENSION_ID);
    const cli = await connect(fixture.url);
    const firstForward = nextMessage(firstExtension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: 'replace-me', action: 'tabs' });
    await firstForward;

    // When a new valid extension replaces it
    const firstClosed = nextClose(firstExtension);
    const replacementFailure = nextMessage(cli);
    const secondExtension = await connect(fixture.url, STORE_EXTENSION_ID);

    // Then stale work fails, and later disconnect work fails separately
    await expect(firstClosed).resolves.toEqual({ code: 1008 });
    expect((await replacementFailure).data.error).toBe('extension-replaced');
    const secondForward = nextMessage(secondExtension);
    sendMessage(cli, PointerMessageType.BROWSER_CMD, { requestId: 'disconnect-me', action: 'tabs' });
    await secondForward;
    const disconnectFailure = nextMessage(cli);
    secondExtension.close();
    expect((await disconnectFailure).data.error).toBe('extension-disconnected');
    await fixture.stop();
  });
});
