import type { NetworkEntry } from '@dom-pointer-mcp/shared/types';
import type { DebuggerClient } from './browser-action-types';
import { field, isRecord } from './browser-action-types';

const MAX_NETWORK_ENTRIES = 500;

type DebuggerEventListener = Parameters<typeof chrome.debugger.onEvent.addListener>[0];

export class NetworkCapture {
  private readonly listeners = new Map<number, DebuggerEventListener>();

  private readonly entries = new Map<number, Map<string, NetworkEntry>>();

  constructor(private readonly debuggerClient: Pick<DebuggerClient, 'isAttached' | 'send'>) {}

  async enable(tabId: number, onEntry: (entry: NetworkEntry) => void): Promise<void> {
    if (this.listeners.has(tabId)) return;
    await this.debuggerClient.send(tabId, 'Network.enable');
    const listener: DebuggerEventListener = (source, method, params) => {
      if (source.tabId !== tabId) return;
      const entry = this.toEntry(method, params);
      if (!entry) return;
      this.store(tabId, entry);
      onEntry(entry);
    };
    this.listeners.set(tabId, listener);
    chrome.debugger.onEvent.addListener(listener);
  }

  async disable(tabId: number): Promise<void> {
    try {
      if (this.debuggerClient.isAttached(tabId)) {
        await this.debuggerClient.send(tabId, 'Network.disable');
      }
    } finally {
      this.disposeTab(tabId);
    }
  }

  disposeTab(tabId: number): void {
    const listener = this.listeners.get(tabId);
    if (listener) chrome.debugger.onEvent.removeListener(listener);
    this.listeners.delete(tabId);
    this.entries.delete(tabId);
  }

  disposeAll(): void {
    [...this.listeners.keys()].forEach((tabId) => this.disposeTab(tabId));
    this.entries.clear();
  }

  query(
    tabId: number,
    query: { readonly filter?: string; readonly type?: string; readonly limit?: number },
  ): readonly NetworkEntry[] {
    const entries = [...(this.entries.get(tabId)?.values() ?? [])];
    const matching = entries.filter((entry) => (
      (!query.filter || entry.url?.includes(query.filter))
      && (!query.type || entry.type === query.type)
    ));
    const limit = Math.min(Math.max(query.limit ?? MAX_NETWORK_ENTRIES, 0), MAX_NETWORK_ENTRIES);
    if (limit === 0) return [];
    return matching.slice(-limit);
  }

  getEntry(tabId: number, requestId: string): NetworkEntry | undefined {
    return this.entries.get(tabId)?.get(requestId);
  }

  async getBody(
    tabId: number,
    requestId: string,
  ): Promise<{ readonly body: string; readonly base64: boolean }> {
    const result = await this.debuggerClient.send(
      tabId,
      'Network.getResponseBody',
      { requestId },
    );
    const body = field(result, 'body');
    return {
      body: typeof body === 'string' ? body : '',
      base64: field(result, 'base64Encoded') === true,
    };
  }

  async getRequestBody(
    tabId: number,
    requestId: string,
  ): Promise<{ readonly requestBody: string }> {
    const result = await this.debuggerClient.send(
      tabId,
      'Network.getRequestPostData',
      { requestId },
    );
    const requestBody = field(result, 'postData');
    return { requestBody: typeof requestBody === 'string' ? requestBody : '' };
  }

  private store(tabId: number, update: NetworkEntry): void {
    const entries = this.entries.get(tabId) ?? new Map<string, NetworkEntry>();
    entries.set(update.reqId, { ...entries.get(update.reqId), ...update });
    while (entries.size > MAX_NETWORK_ENTRIES) {
      const oldest = entries.keys().next().value;
      if (typeof oldest !== 'string') break;
      entries.delete(oldest);
    }
    this.entries.set(tabId, entries);
  }

  private toEntry(method: string, params: object | undefined): NetworkEntry | undefined {
    if (!isRecord(params)) return undefined;
    const { requestId } = params;
    if (typeof requestId !== 'string') return undefined;
    if (method === 'Network.requestWillBeSent') {
      const { request } = params;
      return {
        reqId: requestId,
        url: this.optionalString(field(request, 'url')),
        method: this.optionalString(field(request, 'method')),
        type: this.optionalString(params.type),
        requestBody: this.optionalString(field(request, 'postData')),
        hasRequestBody: field(request, 'hasPostData') === true,
        startedAt: Date.now(),
      };
    }
    if (method === 'Network.responseReceived') {
      const { response } = params;
      const status = field(response, 'status');
      return {
        reqId: requestId,
        url: this.optionalString(field(response, 'url')),
        status: typeof status === 'number' ? status : undefined,
        type: this.optionalString(params.type),
        mimeType: this.optionalString(field(response, 'mimeType')),
      };
    }
    if (method === 'Network.loadingFinished') {
      return { reqId: requestId, finishedAt: Date.now() };
    }
    return undefined;
  }

  private optionalString(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
  }
}
