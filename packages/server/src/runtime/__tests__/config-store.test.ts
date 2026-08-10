import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { readRuntimeConfig, saveLanguage, writeRuntimeConfig } from '../config-store';
import { createRuntimePaths } from '../paths';

describe('runtime config store', () => {
  let testHome: string;

  beforeEach(async () => {
    testHome = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-config-'));
  });

  afterEach(async () => {
    await fs.rm(testHome, { recursive: true, force: true });
  });

  it('defaults to Chinese and port 17007 when config is absent', async () => {
    // Given
    const paths = createRuntimePaths(testHome);

    // When
    const config = await readRuntimeConfig(paths);

    // Then
    expect(config).toEqual({ lang: 'zh', websocketPort: 17007 });
  });

  it('normalizes only the old default port', async () => {
    // Given
    const paths = createRuntimePaths(testHome);
    await fs.mkdir(paths.baseDir);
    await fs.writeFile(paths.configPath, JSON.stringify({ lang: 'en', websocketPort: 7007 }));

    // When
    const config = await readRuntimeConfig(paths);

    // Then
    expect(config).toEqual({ lang: 'en', websocketPort: 17007 });
  });

  it('preserves a valid custom port', async () => {
    // Given
    const paths = createRuntimePaths(testHome);
    await fs.mkdir(paths.baseDir);
    await fs.writeFile(paths.configPath, JSON.stringify({ lang: 'zh', websocketPort: 7333 }));

    // When
    const config = await readRuntimeConfig(paths);

    // Then
    expect(config.websocketPort).toBe(7333);
  });

  it('writes config atomically with private permissions', async () => {
    // Given
    const paths = createRuntimePaths(testHome);

    // When
    await writeRuntimeConfig({ lang: 'en', websocketPort: 7333 }, paths);

    // Then
    const content = JSON.parse(await fs.readFile(paths.configPath, 'utf8'));
    const directoryMode = (await fs.stat(paths.baseDir)).mode.toString(8).slice(-3);
    const fileMode = (await fs.stat(paths.configPath)).mode.toString(8).slice(-3);
    expect(content).toEqual({ lang: 'en', websocketPort: 7333 });
    expect(directoryMode).toBe('700');
    expect(fileMode).toBe('600');
    expect(await fs.readdir(paths.baseDir)).toEqual(['config.json']);
  });

  it('persists language without replacing a custom port', async () => {
    // Given
    const paths = createRuntimePaths(testHome);
    await writeRuntimeConfig({ lang: 'zh', websocketPort: 7333 }, paths);

    // When
    await saveLanguage('en', paths);

    // Then
    await expect(readRuntimeConfig(paths)).resolves.toEqual({
      lang: 'en',
      websocketPort: 7333,
    });
  });
});
