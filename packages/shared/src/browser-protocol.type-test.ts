import {
  BROWSER_ACTIONS,
  type BrowserCommand,
  type BrowserProtocolMessage,
  type BrowserResult,
} from './types';

type Expect<T extends true> = T;
type IsAssignable<From, To> = [From] extends [To] ? true : false;
type IsEqual<Left, Right> = (
  <Value>() => Value extends Left ? 1 : 2
) extends <Value>() => Value extends Right ? 1 : 2 ? true : false;

export const acceptedBrowserCommands = [
  { requestId: '1', action: 'attach', tabId: 7 },
  { requestId: '2', action: 'detach' },
  { requestId: '3', action: 'status' },
  { requestId: '4', action: 'navigate', args: { url: 'https://example.com' } },
  { requestId: '5', action: 'reload' },
  { requestId: '6', action: 'back' },
  { requestId: '7', action: 'forward' },
  { requestId: '8', action: 'content', args: { html: true } },
  { requestId: '9', action: 'snapshot' },
  { requestId: '10', action: 'screenshot', args: { path: '/tmp/page.png' } },
  { requestId: '11', action: 'evaluate', args: { expression: 'document.title' } },
  { requestId: '12', action: 'run', args: { code: 'return document.title' } },
  { requestId: '13', action: 'play', args: { steps: [] } },
  { requestId: '14', action: 'record-start' },
  { requestId: '15', action: 'record-stop', args: { raw: true } },
  { requestId: '16', action: 'click', args: { selector: '#save' } },
  { requestId: '17', action: 'hover', args: { x: 10, y: 20 } },
  { requestId: '18', action: 'type', args: { selector: '#name', text: 'Ada' } },
  { requestId: '19', action: 'insert', args: { text: 'Lovelace' } },
  { requestId: '20', action: 'paste' },
  { requestId: '21', action: 'press', args: { key: 'Enter', modifiers: 2 } },
  { requestId: '22', action: 'scroll', args: { dx: 0, dy: 600 } },
  { requestId: '23', action: 'waitfor', args: { selector: 'main', timeoutMs: 5_000 } },
  { requestId: '24', action: 'upload', args: { selector: 'input', files: ['/tmp/a.txt'] } },
  {
    requestId: '25',
    action: 'emulate',
    args: {
      width: 390, height: 844, dsf: 3, mobile: true,
    },
  },
  { requestId: '26', action: 'tabs' },
  { requestId: '27', action: 'newtab', args: { url: 'https://example.com' } },
  { requestId: '28', action: 'closetab', args: { id: 7 } },
  { requestId: '29', action: 'dialog', args: { accept: false } },
  { requestId: '30', action: 'network', args: { filter: '/api/', type: 'xhr', limit: 20 } },
  { requestId: '31', action: 'network-get', args: { reqId: 'req-1', body: true } },
] as const satisfies readonly BrowserCommand[];

export const correlatedBrowserMessages = [
  { type: 'extension-hello', data: {}, timestamp: 1 },
  { type: 'ping', data: {}, timestamp: 2 },
  { type: 'browser-cmd', data: acceptedBrowserCommands[0], timestamp: 3 },
  { type: 'browser-ack', data: { requestId: '1', accepted: true }, timestamp: 4 },
  { type: 'browser-result', data: { requestId: '1', success: true, result: null }, timestamp: 5 },
  {
    type: 'browser-event',
    data: { tabId: 7, kind: 'network', entry: { reqId: 'req-1', method: 'GET' } },
    timestamp: 6,
  },
] as const satisfies readonly BrowserProtocolMessage[];

export type RejectsUnknownAction = Expect<
IsEqual<IsAssignable<{ readonly requestId: 'x'; readonly action: 'cookies' }, BrowserCommand>, false>
>;
export type RejectsNavigateWithoutUrl = Expect<
IsEqual<IsAssignable<{ readonly requestId: 'x'; readonly action: 'navigate' }, BrowserCommand>, false>
>;
export type RejectsIncompleteCoordinates = Expect<
IsEqual<IsAssignable<{
  readonly requestId: 'x';
  readonly action: 'click';
  readonly args: { readonly x: 1 };
}, BrowserCommand>, false>
>;
export type RejectsUncorrelatedAck = Expect<
IsEqual<IsAssignable<{
  readonly type: 'browser-ack';
  readonly data: { readonly accepted: true };
  readonly timestamp: 1;
}, BrowserProtocolMessage>, false>
>;
export type RejectsSuccessWithError = Expect<
IsEqual<IsAssignable<{
  readonly requestId: 'x';
  readonly success: true;
  readonly error: 'failed';
}, BrowserResult>, false>
>;
export type RejectsFailureWithoutError = Expect<
IsEqual<IsAssignable<{
  readonly requestId: 'x';
  readonly success: false;
}, BrowserResult>, false>
>;
export type ResultPayloadStaysUnknown = Expect<IsEqual<BrowserResult['result'], unknown>>;
export type CoversEveryAcceptedAction = Expect<
IsEqual<(typeof BROWSER_ACTIONS)[number], BrowserCommand['action']>
>;
