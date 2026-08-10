import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { migrateLegacyHome } from '../legacy-migration';
import { createRuntimePaths } from '../paths';

describe('legacy home migration', () => {
  let testHome: string;

  beforeEach(async () => {
    testHome = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-migration-'));
  });

  afterEach(async () => {
    await fs.rm(testHome, { recursive: true, force: true });
  });

  it('copies legacy data and rewrites absolute paths without changing the source', async () => {
    // Given
    const paths = createRuntimePaths(testHome);
    const legacyScreenshot = path.join(paths.legacyBaseDir, 'screenshots', 'selection.png');
    await fs.mkdir(path.dirname(legacyScreenshot), { recursive: true });
    await fs.writeFile(legacyScreenshot, 'image');
    const legacyState = JSON.stringify({ screenshot: { path: legacyScreenshot } }, null, 2);
    await fs.writeFile(path.join(paths.legacyBaseDir, 'shared-state.json'), legacyState);

    // When
    const result = await migrateLegacyHome(paths);

    // Then
    const migratedState = await fs.readFile(paths.sharedStatePath, 'utf8');
    expect(result.copiedFiles).toBe(2);
    expect(migratedState).toContain(path.join(paths.screenshotsDir, 'selection.png'));
    await expect(fs.readFile(legacyScreenshot, 'utf8')).resolves.toBe('image');
    await expect(fs.readFile(
      path.join(paths.legacyBaseDir, 'shared-state.json'),
      'utf8',
    )).resolves.toBe(legacyState);
  });

  it('does not overwrite destination files and is idempotent', async () => {
    // Given
    const paths = createRuntimePaths(testHome);
    await fs.mkdir(paths.legacyBaseDir);
    await fs.mkdir(paths.baseDir);
    await fs.writeFile(path.join(paths.legacyBaseDir, 'shared-state.json'), 'legacy');
    await fs.writeFile(paths.sharedStatePath, 'newer');

    // When
    const first = await migrateLegacyHome(paths);
    const second = await migrateLegacyHome(paths);

    // Then
    await expect(fs.readFile(paths.sharedStatePath, 'utf8')).resolves.toBe('newer');
    expect(first.copiedFiles).toBe(0);
    expect(second.copiedFiles).toBe(0);
  });

  it('normalizes the old default in a copied config', async () => {
    // Given
    const paths = createRuntimePaths(testHome);
    await fs.mkdir(paths.legacyBaseDir);
    await fs.writeFile(
      path.join(paths.legacyBaseDir, 'config.json'),
      JSON.stringify({ lang: 'en', websocketPort: 7007 }),
    );

    // When
    await migrateLegacyHome(paths);

    // Then
    const config = JSON.parse(await fs.readFile(paths.configPath, 'utf8'));
    expect(config).toEqual({ lang: 'en', websocketPort: 17007 });
  });

  it('does nothing when the legacy home is absent', async () => {
    // Given
    const paths = createRuntimePaths(testHome);

    // When
    const result = await migrateLegacyHome(paths);

    // Then
    expect(result.copiedFiles).toBe(0);
  });
});
