import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import { LogLevel } from '@dom-pointer-mcp/shared/logger';
import type { ExtensionConfig } from '../utils/config';

const sender = {
  connect: jest.fn().mockResolvedValue(true),
  connected: true,
  disconnect: jest.fn(),
  keepAlive: jest.fn(),
  onBrowserCommand: jest.fn(),
  sendBrowserEvent: jest.fn().mockResolvedValue(undefined),
  sendBrowserResult: jest.fn().mockResolvedValue(undefined),
};
const debuggerService = {
  detach: jest.fn().mockResolvedValue(undefined),
  onDetached: jest.fn(),
};
const networkCapture = {
  disable: jest.fn().mockResolvedValue(undefined),
  disposeAll: jest.fn(),
  disposeTab: jest.fn(),
};
const runner = { run: jest.fn() };
const configStorage = {
  load: jest.fn(),
  onChange: jest.fn(),
};

jest.mock('../services/element-sender-service', () => ({
  ElementSenderService: jest.fn(() => sender),
}));
jest.mock('../services/debugger-service', () => ({
  DebuggerService: jest.fn(() => debuggerService),
}));
jest.mock('../services/network-capture', () => ({
  NetworkCapture: jest.fn(() => networkCapture),
}));
jest.mock('../services/browser-action-runner', () => ({
  BrowserActionRunner: jest.fn(() => runner),
}));
jest.mock('../services/config-storage-service', () => ({
  __esModule: true,
  default: configStorage,
}));

type Config = ExtensionConfig;

function config(enabled: boolean, port = 17007): Config {
  return {
    enabled: true,
    locale: 'zh',
    websocket: { port },
    logger: { enabled: false, level: LogLevel.DEBUG },
    behavior: {
      clearAfterSend: true,
      captureScreenshot: false,
      showHistoryDrawer: false,
    },
    trigger: { modifierKey: 'Alt' },
    browserAutomation: { enabled },
  };
}

async function flush(): Promise<void> {
  for (let tick = 0; tick < 8; tick += 1) await Promise.resolve();
}

describe('background automation lifecycle', () => {
  let changeConfig: (next: Config) => void;
  let receiveCommand: (command: BrowserCommand) => void;
  let externalDetach: (tabId: number) => void;

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.resetModules();
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value: {
        alarms: {
          create: jest.fn(),
          clear: jest.fn().mockResolvedValue(true),
          onAlarm: { addListener: jest.fn() },
        },
        debugger: { onDetach: { addListener: jest.fn() } },
        runtime: { onMessage: { addListener: jest.fn() } },
        tabs: {},
        windows: { WINDOW_ID_CURRENT: -2 },
      },
    });
    configStorage.load.mockResolvedValue(config(true));
    configStorage.onChange.mockImplementation((listener: (next: Config) => void) => {
      changeConfig = listener;
    });
    sender.onBrowserCommand.mockImplementation((listener: (command: BrowserCommand) => void) => {
      receiveCommand = listener;
    });
    debuggerService.onDetached.mockImplementation((listener: (tabId: number) => void) => {
      externalDetach = listener;
    });
    await import('../background');
    await flush();
  });

  it('fully cleans automation resources on disable and reconnects once on re-enable', async () => {
    // Given an attach command resolved the actual active tab rather than command.tabId
    runner.run.mockResolvedValue({ success: true, result: { attached: 42 } });
    receiveCommand({ requestId: 'attach-1', action: 'attach' });
    await flush();

    // When automation is disabled and enabled again
    changeConfig(config(false));
    await flush();
    changeConfig(config(true));
    await flush();

    // Then alarms, sessions, network state and transport are released before one reconnect
    expect(chrome.alarms.clear).toHaveBeenCalledWith('dom-pointer-automation-keepalive');
    expect(networkCapture.disposeAll).toHaveBeenCalledTimes(1);
    expect(debuggerService.detach).toHaveBeenCalledWith(42);
    expect(sender.disconnect).toHaveBeenCalledTimes(1);
    expect(sender.connect).toHaveBeenCalledTimes(2);
  });

  it('disposes network and session state after an external debugger detach', async () => {
    // Given an attached automation session on the resolved active tab
    runner.run.mockResolvedValue({ success: true, result: { attached: 42 } });
    receiveCommand({ requestId: 'attach-1', action: 'attach' });
    await flush();

    // When Chrome externally detaches the debugger and automation is later disabled
    externalDetach(42);
    changeConfig(config(false));
    await flush();

    // Then the detached tab is disposed and is not detached a second time
    expect(networkCapture.disposeTab).toHaveBeenCalledWith(42);
    expect(debuggerService.detach).not.toHaveBeenCalledWith(42);
  });

  it('reconnects once when the daemon port changes while automation stays enabled', async () => {
    // Given automation is connected to the initial configured port
    expect(sender.connect).toHaveBeenCalledWith(17007);

    // When only the daemon port changes
    changeConfig(config(true, 17008));
    await flush();

    // Then the transport reconnects exactly once to the new port
    expect(sender.connect).toHaveBeenCalledTimes(2);
    expect(sender.connect).toHaveBeenLastCalledWith(17008);
  });
});
