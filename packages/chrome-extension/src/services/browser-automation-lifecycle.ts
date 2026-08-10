import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import type { RunnerResult } from './browser-action-types';
import { field } from './browser-action-types';

type AutomationTransport = {
  readonly connect: (port: number) => Promise<boolean>;
  readonly disconnect: () => void;
  readonly keepAlive: (enabled: boolean) => void;
};

type AutomationDebugger = {
  readonly detach: (tabId: number) => Promise<void>;
  readonly onDetached: (listener: (tabId: number) => void) => void;
};

type AutomationNetwork = {
  readonly disable: (tabId: number) => Promise<void>;
  readonly disposeTab: (tabId: number) => void;
  readonly disposeAll: () => void;
};

type AutomationLifecycleOptions = {
  readonly transport: AutomationTransport;
  readonly debuggerClient: AutomationDebugger;
  readonly networkCapture: AutomationNetwork;
  readonly alarmName: string;
};

export class BrowserAutomationLifecycle {
  private readonly sessionTabs = new Set<number>();

  private transition: Promise<void> = Promise.resolve();

  private enabled = false;

  private port: number | null = null;

  constructor(private readonly options: AutomationLifecycleOptions) {
    options.debuggerClient.onDetached((tabId) => {
      this.sessionTabs.delete(tabId);
      options.networkCapture.disposeTab(tabId);
    });
  }

  setEnabled(enabled: boolean, port: number): Promise<void> {
    const apply = (): Promise<void> => (enabled ? this.enable(port) : this.disable());
    this.transition = this.transition.then(apply, apply);
    return this.transition;
  }

  trackCommand(command: BrowserCommand, result: RunnerResult): void {
    if (!result.success) return;
    if (command.action === 'attach') {
      const tabId = field(result.result, 'attached');
      if (typeof tabId === 'number') this.sessionTabs.add(tabId);
    }
    if (command.action === 'detach') {
      const tabId = field(result.result, 'detached');
      if (typeof tabId === 'number') this.sessionTabs.delete(tabId);
    }
  }

  private async enable(port: number): Promise<void> {
    if (this.enabled && this.port === port) return;
    if (!this.enabled) {
      chrome.alarms.create(this.options.alarmName, { periodInMinutes: 0.5 });
      this.options.transport.keepAlive(true);
    }
    this.enabled = true;
    this.port = port;
    await this.options.transport.connect(port);
  }

  private async disable(): Promise<void> {
    this.enabled = false;
    this.port = null;
    try {
      await chrome.alarms.clear(this.options.alarmName);
    } finally {
      const tabs = [...this.sessionTabs];
      await Promise.allSettled(tabs.map((tabId) => this.options.networkCapture.disable(tabId)));
      await Promise.allSettled(tabs.map((tabId) => this.options.debuggerClient.detach(tabId)));
      this.options.networkCapture.disposeAll();
      this.sessionTabs.clear();
      this.options.transport.keepAlive(false);
      this.options.transport.disconnect();
    }
  }
}
