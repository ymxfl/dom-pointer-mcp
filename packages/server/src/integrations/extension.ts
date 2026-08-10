import fs from 'fs/promises';
import path from 'path';

export type ExtensionDeployOptions = {
  readonly sourceDirectory: string;
  readonly homeDirectory: string;
};

export type PathExists = (candidate: string) => Promise<boolean>;

export class BundledExtensionNotFoundError extends Error {
  public readonly name = 'BundledExtensionNotFoundError';

  public constructor(readonly serverDirectory: string) {
    super(`Bundled DOM Pointer extension not found from ${serverDirectory}`);
  }
}

async function pathExists(candidate: string): Promise<boolean> {
  try {
    await fs.access(candidate);
    return true;
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

export async function resolveBundledExtensionSource(
  serverDirectory: string,
  exists: PathExists = pathExists,
): Promise<string> {
  const candidates = [
    path.join(serverDirectory, 'extension'),
    path.resolve(serverDirectory, '../chrome-extension/dist'),
  ];
  const availability = await Promise.all(candidates.map((candidate) => exists(candidate)));
  const availableIndex = availability.findIndex((available) => available);
  const available = candidates[availableIndex];
  if (available !== undefined) return available;
  throw new BundledExtensionNotFoundError(serverDirectory);
}

export async function deployBundledExtension(options: ExtensionDeployOptions): Promise<string> {
  const destination = path.join(options.homeDirectory, '.dom-pointer', 'extension');
  await fs.access(options.sourceDirectory);
  await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  await fs.rm(destination, { recursive: true, force: true });
  await fs.cp(options.sourceDirectory, destination, { recursive: true });
  return destination;
}
