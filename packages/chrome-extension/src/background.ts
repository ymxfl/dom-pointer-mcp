import {
  ConnectionStatus,
  PointerMessageType,
  type BrowserResult,
} from '@dom-pointer-mcp/shared/types';
import logger from './utils/logger';
import { ElementSenderService } from './services/element-sender-service';
import { ExtensionConfig } from './utils/config';
import ConfigStorageService from './services/config-storage-service';
import { DebuggerService } from './services/debugger-service';
import { NetworkCapture } from './services/network-capture';
import { BrowserActionRunner } from './services/browser-action-runner';
import { BrowserAutomationLifecycle } from './services/browser-automation-lifecycle';

let elementSender: ElementSenderService;
let currentConfig: ExtensionConfig;
let automationLifecycle: BrowserAutomationLifecycle;

const KEEPALIVE_ALARM = 'dom-pointer-automation-keepalive';

function applyBrowserAutomationMode(enabled: boolean): void {
  automationLifecycle.setEnabled(enabled, currentConfig.websocket.port).catch((error) => {
    logger.warn('Automation lifecycle transition failed', error);
  });
}

// Initialize when service worker starts
async function initialize() {
  currentConfig = await ConfigStorageService.load();

  // Create the service (no connection on startup)
  elementSender = new ElementSenderService();

  const debuggerService = new DebuggerService();
  const networkCapture = new NetworkCapture(debuggerService);
  automationLifecycle = new BrowserAutomationLifecycle({
    transport: elementSender,
    debuggerClient: debuggerService,
    networkCapture,
    alarmName: KEEPALIVE_ALARM,
  });
  const runner = new BrowserActionRunner(debuggerService, networkCapture, {
    isSessionTab: (tabId) => debuggerService.isAttached(tabId),
    onNetworkEntry: (event) => {
      elementSender.sendBrowserEvent(event, currentConfig.websocket.port).catch((error) => {
        logger.warn('Browser network event delivery failed', error);
      });
    },
  });

  elementSender.onBrowserCommand((command) => {
    runner.run(command).then(async (result) => {
      automationLifecycle.trackCommand(command, result);
      const response: BrowserResult = result.success
        ? { requestId: command.requestId, success: true, result: result.result }
        : { requestId: command.requestId, success: false, error: result.error };
      await elementSender.sendBrowserResult(response, currentConfig.websocket.port);
    }).catch((error) => {
      logger.warn('Browser command result delivery failed', error);
    });
  });

  applyBrowserAutomationMode(currentConfig.browserAutomation.enabled);

  logger.info('DOM Pointer background loaded', {
    enabled: currentConfig.enabled,
    port: currentConfig.websocket.port,
    browserAutomation: currentConfig.browserAutomation.enabled,
  });
}

const ready = initialize();

// Listen for config changes
ConfigStorageService.onChange((newConfig: ExtensionConfig) => {
  logger.info('⚙️ Config changed:', newConfig);

  // Simply update the config - ElementSenderService handles port changes automatically
  const automationChanged = currentConfig.browserAutomation.enabled
    !== newConfig.browserAutomation.enabled;
  const portChanged = currentConfig.websocket.port !== newConfig.websocket.port;
  currentConfig = newConfig;
  if (automationChanged || (portChanged && newConfig.browserAutomation.enabled)) {
    applyBrowserAutomationMode(newConfig.browserAutomation.enabled);
  }

  if (newConfig.enabled) {
    logger.info('✅ Extension enabled');
  } else {
    logger.info('❌ Extension disabled');
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== KEEPALIVE_ALARM) return;
  ready.then(() => {
    if (!currentConfig.browserAutomation.enabled) return false;
    return elementSender.connect(currentConfig.websocket.port);
  }).catch((error) => {
    logger.warn('Automation WebSocket reconnect failed', error);
  });
});

// Listen for messages from content script
chrome.runtime.onMessage
  .addListener((request, sender, sendResponse) => {
    if (request.type === 'CAPTURE_VISIBLE_TAB_SCREENSHOT') {
      ready.then(() => {
        const windowId = sender.tab?.windowId;
        chrome.tabs.captureVisibleTab(
          windowId ?? chrome.windows.WINDOW_ID_CURRENT,
          { format: 'png' },
          (dataUrl) => {
            if (chrome.runtime.lastError || !dataUrl) {
              sendResponse({
                success: false,
                error: chrome.runtime.lastError?.message ?? 'Unable to capture visible tab',
              });
              return;
            }
            sendResponse({ success: true, dataUrl });
          },
        );
      }).catch((error) => {
        sendResponse({ success: false, error: (error as Error).message });
      });
      return true;
    }

    if (request.type === 'GET_AUTOMATION_STATUS') {
      ready.then(() => {
        sendResponse({
          enabled: currentConfig.browserAutomation.enabled,
          connected: elementSender.connected,
        });
      }).catch((error) => {
        logger.warn('Automation status request failed', error);
        sendResponse({ enabled: false, connected: false });
      });
      return true;
    }

    if (request.type === 'RECONNECT_AUTOMATION') {
      ready.then(async () => {
        if (currentConfig.browserAutomation.enabled) {
          elementSender.keepAlive(true);
          await elementSender.connect(currentConfig.websocket.port);
        }
        sendResponse({ connected: elementSender.connected });
      }).catch((error) => {
        logger.warn('Automation reconnect request failed', error);
        sendResponse({ connected: false });
      });
      return true;
    }

    if (request.type === 'SELECTION_SENT' && request.data) {
      ready.then(() => elementSender.sendSelection(
        request.data,
        currentConfig.websocket.port,
        (status, error) => {
          switch (status) {
            case ConnectionStatus.CONNECTING:
              logger.info('🔄 Connecting to WebSocket...');
              break;
            case ConnectionStatus.CONNECTED:
              logger.info('✅ Connected');
              break;
            case ConnectionStatus.SENDING:
              logger.info('📤 Sending selection...');
              break;
            case ConnectionStatus.SENT:
              logger.info('✓ Selection sent successfully');
              break;
            case ConnectionStatus.ERROR:
              logger.error('❌ Failed:', error);
              break;
            default:
              break;
          }
        },
      )).then((ack) => {
        sendResponse({ success: true, data: ack });
      }).catch((error) => {
        logger.error('❌ Failed to send selection:', error);
        sendResponse({ success: false, error: (error as Error).message });
      });
      return true;
    }

    if (request.type === PointerMessageType.HISTORY_LIST_REQUEST) {
      ready.then(() => elementSender.listHistory(currentConfig.websocket.port))
        .then((data) => {
          sendResponse({ success: true, data });
        })
        .catch((error) => {
          logger.error('❌ Failed to list history:', error);
          sendResponse({ success: false, error: (error as Error).message });
        });
      return true;
    }

    if (request.type === PointerMessageType.HISTORY_GET_REQUEST && request.selectionId) {
      ready.then(() => elementSender.getHistorySelection(
        request.selectionId,
        currentConfig.websocket.port,
      ))
        .then((data) => {
          sendResponse({ success: true, data });
        })
        .catch((error) => {
          logger.error('❌ Failed to get history selection:', error);
          sendResponse({ success: false, error: (error as Error).message });
        });
      return true;
    }

    if (request.type === PointerMessageType.HISTORY_CLEAR_REQUEST) {
      ready.then(() => elementSender.clearHistory(
        request.selectionId,
        currentConfig.websocket.port,
      ))
        .then((data) => {
          sendResponse({ success: true, data });
        })
        .catch((error) => {
          logger.error('❌ Failed to clear history:', error);
          sendResponse({ success: false, error: (error as Error).message });
        });
      return true;
    }

    return true; // Keep message channel open for async response
  });
