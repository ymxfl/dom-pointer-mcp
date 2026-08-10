import { DaemonRuntime } from './daemon-runtime';
import logger from './logger';

type StartOptions = {
  readonly port: number;
};

let activeRuntime: DaemonRuntime | null = null;

async function stopActiveRuntime(): Promise<void> {
  if (activeRuntime === null) return;
  logger.info('👆 Shutting down DOM Pointer daemon...');
  await activeRuntime.stop();
}

function handleShutdownSignal(): void {
  stopActiveRuntime().catch((error) => {
    logger.error('Failed to stop DOM Pointer daemon:', error);
    process.exit(1);
  });
}

function setupProcessHandlers(): void {
  process.once('SIGTERM', handleShutdownSignal);
  process.once('SIGINT', handleShutdownSignal);
  process.once('SIGHUP', handleShutdownSignal);
  process.once('SIGUSR2', handleShutdownSignal);
}

async function start(options: StartOptions): Promise<void> {
  const runtime = new DaemonRuntime({
    port: options.port,
    onStopped: () => process.exit(0),
  });
  activeRuntime = runtime;
  setupProcessHandlers();

  try {
    const address = await runtime.start();
    logger.info(
      `👆 DOM Pointer daemon on http://${address.host}:${address.port} (ws: /ws)`,
    );
  } catch (error) {
    logger.error('Failed to start DOM Pointer daemon:', error);
    process.exit(1);
  }
}

export default start;
