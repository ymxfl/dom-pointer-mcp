import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { readRuntimeConfig, writeRuntimeConfig } from '../../runtime/config-store';
import { createRuntimePaths } from '../../runtime/paths';
import { readLanguage, writeLanguage } from '../language';

describe('persisted language', () => {
  it('round-trips English while preserving the configured port', async () => {
    // Given
    const testHome = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-language-'));
    const paths = createRuntimePaths(testHome);

    try {
      await writeRuntimeConfig({ lang: 'zh', websocketPort: 7333 }, paths);

      // When
      await writeLanguage('en', paths);

      // Then
      await expect(readLanguage(paths)).resolves.toBe('en');
      await expect(readRuntimeConfig(paths)).resolves.toEqual({
        lang: 'en',
        websocketPort: 7333,
      });
    } finally {
      await fs.rm(testHome, { recursive: true, force: true });
    }
  });
});
