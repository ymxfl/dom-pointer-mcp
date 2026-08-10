#!/usr/bin/env node

import { createDefaultCliDependencies } from './cli-dependencies';
import { runCli } from './cli-program';

async function main(): Promise<void> {
  try {
    process.exitCode = await runCli(process.argv.slice(2), createDefaultCliDependencies());
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

main();
