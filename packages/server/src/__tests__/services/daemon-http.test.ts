import { createDaemonHttpServer } from '../../services/daemon-http';
import logger from '../../logger';
import {
  STORE_EXTENSION_ID,
  UNPACKED_EXTENSION_ID,
} from '../../services/extension-identity';

const CLI_HEADERS = { 'X-Dom-Pointer': 'cli' } as const;

jest.mock('../../logger', () => ({
  error: jest.fn(),
}));

async function listen(server: ReturnType<typeof createDaemonHttpServer>): Promise<string> {
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Expected an IP socket address');
  }
  return `http://127.0.0.1:${address.port}`;
}

describe('daemon HTTP lifecycle', () => {
  it('returns stable status keys when a CLI supplies the lifecycle header', async () => {
    // Given a daemon with a connected extension
    const server = createDaemonHttpServer({
      hasExtension: () => true,
      onShutdown: async () => {},
    });
    const baseUrl = await listen(server);

    // When the CLI requests status
    const response = await fetch(`${baseUrl}/status`, { headers: CLI_HEADERS });
    const status = await response.json();

    // Then only the stable status contract is returned
    expect(response.status).toBe(200);
    expect(Object.keys(status)).toEqual([
      'ok', 'pid', 'version', 'extensionConnected', 'uptime',
    ]);
    expect(status).toMatchObject({
      ok: true,
      pid: process.pid,
      extensionConnected: true,
    });
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('rejects lifecycle routes without X-Dom-Pointer', async () => {
    // Given a listening daemon
    const server = createDaemonHttpServer({
      hasExtension: () => false,
      onShutdown: async () => {},
    });
    const baseUrl = await listen(server);

    // When an unauthenticated caller requests status
    const response = await fetch(`${baseUrl}/status`);

    // Then the lifecycle route is forbidden
    expect(response.status).toBe(403);
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('permits ping only from an exact allowed chrome extension origin', async () => {
    // Given a listening daemon
    const server = createDaemonHttpServer({
      hasExtension: () => false,
      onShutdown: async () => {},
    });
    const baseUrl = await listen(server);

    // When extension and non-extension callers ping it
    const storeResponse = await fetch(`${baseUrl}/ping`, {
      headers: { Origin: `chrome-extension://${STORE_EXTENSION_ID}` },
    });
    const unpackedResponse = await fetch(`${baseUrl}/ping`, {
      headers: { Origin: `chrome-extension://${UNPACKED_EXTENSION_ID}` },
    });
    const nodeResponse = await fetch(`${baseUrl}/ping`);
    const pageResponse = await fetch(`${baseUrl}/ping`, {
      headers: { Origin: 'https://example.com' },
    });
    const arbitraryExtensionResponse = await fetch(`${baseUrl}/ping`, {
      headers: { Origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' },
    });

    // Then only the two exact extension identities are accepted
    expect(storeResponse.status).toBe(200);
    expect(unpackedResponse.status).toBe(200);
    expect(storeResponse.headers.get('access-control-allow-origin'))
      .toBe(`chrome-extension://${STORE_EXTENSION_ID}`);
    expect(nodeResponse.status).toBe(403);
    expect(pageResponse.status).toBe(403);
    expect(arbitraryExtensionResponse.status).toBe(403);
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('acknowledges shutdown before invoking deterministic cleanup', async () => {
    // Given a listening daemon with an observable shutdown hook
    let resolveShutdown: (() => void) | undefined;
    const shutdown = new Promise<void>((resolve) => { resolveShutdown = resolve; });
    const server = createDaemonHttpServer({
      hasExtension: () => false,
      onShutdown: async () => { resolveShutdown?.(); },
    });
    const baseUrl = await listen(server);

    // When the CLI requests shutdown
    const response = await fetch(`${baseUrl}/shutdown`, {
      method: 'POST',
      headers: CLI_HEADERS,
    });

    // Then the response succeeds and cleanup is invoked
    expect(response.status).toBe(200);
    await shutdown;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('logs a shutdown rejection after the response finishes', async () => {
    // Given a listening daemon whose shutdown hook rejects
    const shutdownError = new Error('shutdown failed');
    const server = createDaemonHttpServer({
      hasExtension: () => false,
      onShutdown: jest.fn().mockRejectedValue(shutdownError),
    });
    const baseUrl = await listen(server);

    // When the CLI requests shutdown and the response finishes
    const response = await fetch(`${baseUrl}/shutdown`, {
      method: 'POST',
      headers: CLI_HEADERS,
    });
    await new Promise<void>((resolve) => { setImmediate(resolve); });
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });

    // Then the acknowledged failure is logged exactly once
    expect(response.status).toBe(200);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(expect.any(String), shutdownError);
  });
});
