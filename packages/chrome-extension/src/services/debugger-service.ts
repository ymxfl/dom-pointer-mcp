import logger from '../utils/logger';
import type { DebuggerClient } from './browser-action-types';

const DEBUGGER_PROTOCOL_VERSION = '1.3';

export class DebuggerService implements DebuggerClient {
  private readonly attachedTabs = new Set<number>();

  private readonly detachListeners = new Set<(tabId: number) => void>();

  constructor() {
    chrome.debugger.onDetach.addListener((source, reason) => {
      if (typeof source.tabId !== 'number') return;
      const { tabId } = source;
      this.attachedTabs.delete(tabId);
      this.detachListeners.forEach((listener) => listener(tabId));
      logger.info('Debugger detached', { tabId, reason });
    });
  }

  isAttached(tabId: number): boolean {
    return this.attachedTabs.has(tabId);
  }

  onDetached(listener: (tabId: number) => void): void {
    this.detachListeners.add(listener);
  }

  async attach(tabId: number): Promise<void> {
    if (this.isAttached(tabId)) return;
    await new Promise<void>((resolve, reject) => {
      chrome.debugger.attach({ tabId }, DEBUGGER_PROTOCOL_VERSION, () => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          reject(new Error(runtimeError.message));
          return;
        }
        this.attachedTabs.add(tabId);
        resolve();
      });
    });
  }

  async detach(tabId: number): Promise<void> {
    if (!this.isAttached(tabId)) return;
    await new Promise<void>((resolve, reject) => {
      chrome.debugger.detach({ tabId }, () => {
        const runtimeError = chrome.runtime.lastError;
        this.attachedTabs.delete(tabId);
        if (runtimeError) {
          reject(new Error(runtimeError.message));
          return;
        }
        resolve();
      });
    });
  }

  async send(
    tabId: number,
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      chrome.debugger.sendCommand({ tabId }, method, params, (result) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          reject(new Error(runtimeError.message));
          return;
        }
        resolve(result);
      });
    });
  }
}
