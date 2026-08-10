import {
  BROWSER_ACTIONS,
  type BrowserAction,
  type BrowserCommand,
  type BrowserPlayStep,
} from '@dom-pointer-mcp/shared/types';
import type {
  DebuggerClient,
  NetworkClient,
  RunnerOptions,
  RunnerResult,
} from './browser-action-types';
import { errorMessage, isRecord } from './browser-action-types';
import { BrowserPageActions } from './browser-page-actions';
import { BrowserInputActions } from './browser-input-actions';

type PlayResult = {
  readonly index: number;
  readonly action: BrowserAction;
  readonly result: unknown;
};

export const SUPPORTED_BROWSER_ACTIONS = BROWSER_ACTIONS;

export class BrowserActionRunner {
  private readonly pageActions: BrowserPageActions;

  private readonly inputActions: BrowserInputActions;

  constructor(
    private readonly debuggerClient: DebuggerClient,
    private readonly networkClient: NetworkClient,
    private readonly options: RunnerOptions,
  ) {
    this.pageActions = new BrowserPageActions(debuggerClient);
    this.inputActions = new BrowserInputActions(debuggerClient);
  }

  async run(command: BrowserCommand): Promise<RunnerResult> {
    try {
      return { success: true, result: await this.runCommand(command) };
    } catch (error) {
      return { success: false, error: errorMessage(error) };
    }
  }

  private async runCommand(command: BrowserCommand): Promise<unknown> {
    switch (command.action) {
      case 'tabs':
        return this.listTabs();
      case 'newtab': {
        const tab = await chrome.tabs.create({ url: command.args.url });
        return { id: tab.id, url: tab.url };
      }
      case 'closetab': {
        const tabId = command.args.id ?? command.tabId ?? await this.resolveTabId(command);
        await chrome.tabs.remove(tabId);
        return { closed: tabId };
      }
      case 'back': {
        const tabId = await this.resolveTabId(command);
        await chrome.tabs.goBack(tabId);
        return { back: tabId };
      }
      case 'forward': {
        const tabId = await this.resolveTabId(command);
        await chrome.tabs.goForward(tabId);
        return { forward: tabId };
      }
      case 'status': {
        const tabId = await this.resolveTabId(command);
        return { tabId, attached: this.debuggerClient.isAttached(tabId) };
      }
      case 'attach':
        return this.attach(command);
      case 'detach':
        return this.detach(command);
      case 'network': {
        const tabId = await this.resolveTabId(command);
        return this.networkClient.query(tabId, command.args);
      }
      case 'network-get':
        return this.getNetwork(command);
      case 'play': {
        const tabId = await this.resolveTabId(command);
        return this.withTab(tabId, () => this.play(command.args.steps, command));
      }
      case 'navigate':
      case 'reload':
      case 'content':
      case 'snapshot':
      case 'screenshot':
      case 'evaluate':
      case 'run':
      case 'record-start':
      case 'record-stop': {
        const tabId = await this.resolveTabId(command);
        return this.withTab(tabId, () => this.pageActions.run(command, tabId));
      }
      case 'click':
      case 'hover':
      case 'type':
      case 'insert':
      case 'paste':
      case 'press':
      case 'scroll':
      case 'waitfor':
      case 'upload':
      case 'emulate':
      case 'dialog': {
        const tabId = await this.resolveTabId(command);
        return this.withTab(tabId, () => this.inputActions.run(command, tabId));
      }
      default:
        throw new Error(`Unsupported browser action: ${JSON.stringify(command)}`);
    }
  }

  private async resolveTabId(command: BrowserCommand): Promise<number> {
    if (typeof command.tabId === 'number') return command.tabId;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (typeof tab?.id !== 'number') throw new Error('No active tab');
    return tab.id;
  }

  private async withTab<T>(tabId: number, operation: () => Promise<T>): Promise<T> {
    const persistent = this.options.isSessionTab(tabId) || this.debuggerClient.isAttached(tabId);
    if (!persistent) await this.debuggerClient.attach(tabId);
    try {
      return await operation();
    } finally {
      if (!persistent) await this.debuggerClient.detach(tabId);
    }
  }

  private async attach(command: BrowserCommand): Promise<unknown> {
    const tabId = await this.resolveTabId(command);
    await this.debuggerClient.attach(tabId);
    try {
      await this.networkClient.enable(tabId, (entry) => {
        this.options.onNetworkEntry({ tabId, kind: 'network', entry });
      });
    } catch (error) {
      await this.debuggerClient.detach(tabId);
      throw error;
    }
    return { attached: tabId };
  }

  private async detach(command: BrowserCommand): Promise<unknown> {
    const tabId = await this.resolveTabId(command);
    try {
      await this.networkClient.disable(tabId);
    } finally {
      await this.debuggerClient.detach(tabId);
    }
    return { detached: tabId };
  }

  private async getNetwork(
    command: Extract<BrowserCommand, { action: 'network-get' }>,
  ): Promise<unknown> {
    const tabId = await this.resolveTabId(command);
    if (!command.args.body) {
      return this.networkClient.getEntry?.(tabId, command.args.reqId) ?? null;
    }
    const response = await this.networkClient.getBody(tabId, command.args.reqId);
    let { requestBody } = command.args;
    if (!requestBody && command.args.needRequestBody) {
      ({ requestBody } = await this.networkClient.getRequestBody(
        tabId,
        command.args.reqId,
      ));
    }
    return requestBody ? { ...response, requestBody } : response;
  }

  private async play(
    steps: readonly BrowserPlayStep[],
    parent: Extract<BrowserCommand, { action: 'play' }>,
  ): Promise<unknown> {
    const initialResults: PlayResult[] = [];
    return steps.reduce<Promise<PlayResult[]>>(async (resultPromise, step, index) => {
      const results = await resultPromise;
      const candidate: unknown = {
        requestId: `${parent.requestId}:${index}`,
        action: step.action,
        args: step.args,
        tabId: step.tabId ?? parent.tabId,
        timeoutMs: step.timeoutMs ?? parent.timeoutMs,
      };
      if (!this.isBrowserCommand(candidate)) throw new Error(`Invalid playback step ${index + 1}`);
      const result = await this.runCommand(candidate);
      return [...results, { index, action: step.action, result }];
    }, Promise.resolve(initialResults)).then((results) => ({ steps: results.length, results }));
  }

  private async listTabs(): Promise<unknown> {
    const tabs = await chrome.tabs.query({});
    return tabs.map((tab) => ({
      id: tab.id,
      url: tab.url,
      title: tab.title,
      active: tab.active,
    }));
  }

  private isBrowserCommand(value: unknown): value is BrowserCommand {
    if (!isRecord(value) || typeof value.requestId !== 'string' || typeof value.action !== 'string') {
      return false;
    }
    return BROWSER_ACTIONS.some((action: BrowserAction) => action === value.action);
  }
}
