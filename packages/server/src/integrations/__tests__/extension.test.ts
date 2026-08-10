import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  deployBundledExtension,
  resolveBundledExtensionSource,
} from '../extension';

describe('bundled extension deployment', () => {
  it('prefers packaged server/extension and falls back to development dist', async () => {
    // Given
    const serverDirectory = '/repo/packages/server';
    const packaged = path.join(serverDirectory, 'extension');
    const development = path.resolve(serverDirectory, '../chrome-extension/dist');

    // When
    const packagedResult = await resolveBundledExtensionSource(
      serverDirectory,
      async (candidate) => candidate === packaged,
    );
    const developmentResult = await resolveBundledExtensionSource(
      serverDirectory,
      async (candidate) => candidate === development,
    );

    // Then
    expect(packagedResult).toBe(packaged);
    expect(developmentResult).toBe(development);
  });

  it('deploys into ~/.dom-pointer/extension', async () => {
    // Given
    const homeDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-extension-'));
    const sourceDirectory = path.join(homeDirectory, 'source');
    await fs.mkdir(sourceDirectory);
    await fs.writeFile(path.join(sourceDirectory, 'manifest.json'), '{}', 'utf8');

    try {
      // When
      const destination = await deployBundledExtension({ sourceDirectory, homeDirectory });

      // Then
      expect(destination).toBe(path.join(homeDirectory, '.dom-pointer', 'extension'));
      await expect(fs.readFile(path.join(destination, 'manifest.json'), 'utf8')).resolves.toBe('{}');
    } finally {
      await fs.rm(homeDirectory, { recursive: true, force: true });
    }
  });
});
