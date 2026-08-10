import { DaemonRuntime } from '../daemon-runtime';
import logger from '../logger';
import start from '../start';

const runtimeStart = jest.fn();
const runtimeStop = jest.fn();

jest.mock('../daemon-runtime', () => ({
  DaemonRuntime: jest.fn().mockImplementation(() => ({
    start: runtimeStart,
    stop: runtimeStop,
  })),
}));

jest.mock('../logger', () => ({
  error: jest.fn(),
  info: jest.fn(),
}));

const SIGNALS = ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGUSR2'] as const;

describe('daemon signal shutdown', () => {
  const originalListeners = new Map(
    SIGNALS.map((signal) => [signal, new Set(process.listeners(signal))]),
  );
  const originalExit = process.exit;
  const exit = jest.fn();

  beforeEach(() => {
    runtimeStart.mockResolvedValue({ host: '127.0.0.1', port: 17007 });
    runtimeStop.mockReset();
    exit.mockReset();
    Object.defineProperty(process, 'exit', { configurable: true, value: exit });
  });

  afterEach(() => {
    SIGNALS.forEach((signal) => {
      process.listeners(signal).forEach((listener) => {
        if (!originalListeners.get(signal)?.has(listener)) process.removeListener(signal, listener);
      });
    });
    Object.defineProperty(process, 'exit', { configurable: true, value: originalExit });
    jest.clearAllMocks();
  });

  it('logs and exits nonzero when runtime stop rejects on a signal', async () => {
    // Given a started daemon whose runtime cannot stop
    const shutdownError = new Error('runtime stop failed');
    runtimeStop.mockRejectedValue(shutdownError);
    await start({ port: 17007 });
    const signalHandler = process.listeners('SIGTERM').find(
      (listener) => !originalListeners.get('SIGTERM')?.has(listener),
    );
    if (signalHandler === undefined) throw new Error('Expected SIGTERM handler');

    // When the process receives a shutdown signal
    const handlerResult = signalHandler('SIGTERM');
    await new Promise<void>((resolve) => { setImmediate(resolve); });

    // Then the failure is logged once and the daemon exits unsuccessfully
    expect(handlerResult).toBeUndefined();
    expect(runtimeStop).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(expect.any(String), shutdownError);
    expect(exit).toHaveBeenCalledWith(1);
    expect(DaemonRuntime).toHaveBeenCalledTimes(1);
  });
});
