import { readRuntimeConfig } from './runtime/config-store';
import start from './start';

async function runDaemon(): Promise<void> {
  const { websocketPort } = await readRuntimeConfig();
  await start({ port: websocketPort });
}

runDaemon();
