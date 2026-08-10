import { createDaemonClient } from '../../services/daemon-client';

describe('daemon lifecycle HTTP client', () => {
  it('parses status when the daemon returns its stable contract', async () => {
    // Given
    let requestInit: RequestInit | undefined;
    const client = createDaemonClient({
      request: async (_url, init) => {
        requestInit = init;
        return new Response(JSON.stringify({
          ok: true,
          pid: 42,
          version: '1.2.3',
          extensionConnected: true,
          uptime: 12.5,
        }), { status: 200 });
      },
      timeoutMilliseconds: 250,
    });

    // When
    const status = await client.status(3210);

    // Then
    expect(status).toEqual({
      pid: 42,
      version: '1.2.3',
      extensionConnected: true,
      uptime: 12.5,
    });
    expect(requestInit?.headers).toEqual({ 'X-Dom-Pointer': 'cli' });
    expect(requestInit?.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns null when no daemon accepts the connection', async () => {
    // Given
    const client = createDaemonClient({
      request: async () => { throw new TypeError('fetch failed'); },
      timeoutMilliseconds: 250,
    });

    // When
    const status = await client.status(3210);

    // Then
    expect(status).toBeNull();
  });

  it('posts an authenticated shutdown request', async () => {
    // Given
    let requestInit: RequestInit | undefined;
    const client = createDaemonClient({
      request: async (_url, init) => {
        requestInit = init;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
      timeoutMilliseconds: 250,
    });

    // When
    await client.shutdown(3210);

    // Then
    expect(requestInit).toMatchObject({
      method: 'POST',
      headers: { 'X-Dom-Pointer': 'cli' },
    });
  });
});
