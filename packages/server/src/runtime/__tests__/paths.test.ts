import os from 'os';
import path from 'path';
import ScreenshotStorageService from '../../services/screenshot-storage-service';
import { DEFAULT_PORT, createRuntimePaths } from '../paths';

describe('runtime paths', () => {
  it('derives all runtime files from the new home directory', () => {
    // Given
    const homeDirectory = path.join(path.sep, 'home', 'alice');

    // When
    const paths = createRuntimePaths(homeDirectory);

    // Then
    expect(paths).toEqual({
      baseDir: path.join(homeDirectory, '.dom-pointer'),
      configPath: path.join(homeDirectory, '.dom-pointer', 'config.json'),
      daemonLogPath: path.join(homeDirectory, '.dom-pointer', 'daemon.log'),
      legacyBaseDir: path.join(homeDirectory, '.dom-pointer-mcp'),
      screenshotsDir: path.join(homeDirectory, '.dom-pointer', 'screenshots'),
      sharedStatePath: path.join(homeDirectory, '.dom-pointer', 'shared-state.json'),
    });
  });

  it('exposes the new websocket default', () => {
    // Given / When / Then
    expect(DEFAULT_PORT).toBe(17007);
  });

  it('points screenshot storage at the new runtime home', () => {
    // Given / When / Then
    expect(ScreenshotStorageService.SCREENSHOT_DIR).toBe(
      path.join(os.homedir(), '.dom-pointer', 'screenshots'),
    );
  });
});
