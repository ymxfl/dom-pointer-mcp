import defaultConfig from '../../utils/config';
import ConfigStorageService from '../../services/config-storage-service';

const NEW_STORAGE_KEY = 'dom_pointer_config';
const LEGACY_STORAGE_KEY = 'dom_pointer_mcp_config';

function installChromeStorage(stored: Readonly<Record<string, unknown>>): jest.Mock {
  const set = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: {
      storage: {
        sync: {
          get: jest.fn().mockResolvedValue(stored),
          set,
        },
        onChanged: { addListener: jest.fn() },
      },
    },
  });
  return set;
}

describe('ConfigStorageService migration', () => {
  it('migrates only the old default port when loading the legacy key', async () => {
    // Given a legacy config that still uses the old default port
    const set = installChromeStorage({
      [LEGACY_STORAGE_KEY]: {
        ...defaultConfig,
        websocket: { port: 7007 },
      },
    });

    // When the config is loaded
    const config = await ConfigStorageService.load();

    // Then the new default is returned and persisted under the new key
    expect(config.websocket.port).toBe(17007);
    expect(set).toHaveBeenCalledWith({
      [NEW_STORAGE_KEY]: expect.objectContaining({ websocket: { port: 17007 } }),
    });
  });

  it('preserves a custom legacy port while writing the new storage key', async () => {
    // Given a legacy config with a user-selected port
    const set = installChromeStorage({
      [LEGACY_STORAGE_KEY]: {
        ...defaultConfig,
        websocket: { port: 7444 },
      },
    });

    // When the config is loaded
    const config = await ConfigStorageService.load();

    // Then the custom port is preserved during key migration
    expect(config.websocket.port).toBe(7444);
    expect(set).toHaveBeenCalledWith({
      [NEW_STORAGE_KEY]: expect.objectContaining({ websocket: { port: 7444 } }),
    });
  });

  it('prefers the new storage key when both keys exist', async () => {
    // Given both current and legacy config values
    const set = installChromeStorage({
      [NEW_STORAGE_KEY]: { ...defaultConfig, websocket: { port: 8123 } },
      [LEGACY_STORAGE_KEY]: { ...defaultConfig, websocket: { port: 7007 } },
    });

    // When the config is loaded
    const config = await ConfigStorageService.load();

    // Then the current value wins without another migration write
    expect(config.websocket.port).toBe(8123);
    expect(set).not.toHaveBeenCalled();
  });
});
