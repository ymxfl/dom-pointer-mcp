import { createServer } from 'http';
import { DaemonRuntime } from '../daemon-runtime';

describe('DaemonRuntime shutdown', () => {
  it('binds loopback and releases its port before shutdown completes', async () => {
    // Given a daemon listening on an ephemeral loopback port
    let resolveStopped: (() => void) | undefined;
    const stopped = new Promise<void>((resolve) => { resolveStopped = resolve; });
    const runtime = new DaemonRuntime({
      port: 0,
      onStopped: () => { resolveStopped?.(); },
    });
    const address = await runtime.start();

    // When its authenticated shutdown route is called
    const response = await fetch(`http://${address.host}:${address.port}/shutdown`, {
      method: 'POST',
      headers: { 'X-Dom-Pointer': 'cli' },
    });
    await stopped;

    // Then shutdown succeeds and another server can immediately claim the port
    expect(response.status).toBe(200);
    expect(address.host).toBe('127.0.0.1');
    const replacement = createServer();
    await new Promise<void>((resolve) => {
      replacement.listen(address.port, address.host, resolve);
    });
    await new Promise<void>((resolve) => {
      replacement.close(() => resolve());
    });
  });
});
