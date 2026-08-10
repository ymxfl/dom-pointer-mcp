import { NetworkCapture } from '../../services/network-capture';

type DebuggerEventListener = (
  source: chrome.debugger.Debuggee,
  method: string,
  params?: object,
) => void;

describe('NetworkCapture', () => {
  let eventListener: DebuggerEventListener | undefined;

  beforeEach(() => {
    eventListener = undefined;
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value: {
        debugger: {
          onEvent: {
            addListener: jest.fn((listener: DebuggerEventListener) => {
              eventListener = listener;
            }),
            removeListener: jest.fn(),
          },
        },
      },
    });
  });

  it('merges lifecycle events and retains at most 500 entries', async () => {
    // Given network capture is enabled for a tab
    const capture = new NetworkCapture({
      isAttached: () => true,
      send: jest.fn().mockResolvedValue({}),
    });
    await capture.enable(7, jest.fn());
    if (!eventListener) throw new Error('debugger event listener was not registered');

    // When 501 requests and one response are observed
    for (let index = 0; index <= 500; index += 1) {
      eventListener(
        { tabId: 7 },
        'Network.requestWillBeSent',
        {
          requestId: `req-${index}`,
          request: { url: `https://example.com/${index}`, method: 'GET' },
          type: 'Fetch',
          timestamp: index,
        },
      );
    }
    eventListener(
      { tabId: 7 },
      'Network.responseReceived',
      {
        requestId: 'req-500',
        response: { url: 'https://example.com/500', status: 204, mimeType: 'text/plain' },
        type: 'Fetch',
        timestamp: 501,
      },
    );

    // Then only the newest 500 merged entries remain
    const entries = capture.query(7, { limit: 999 });
    expect(entries).toHaveLength(500);
    expect(entries[0]?.reqId).toBe('req-1');
    expect(entries[499]).toMatchObject({ reqId: 'req-500', status: 204 });
  });

  it('removes the listener and cached entries when Network.disable rejects', async () => {
    // Given a tab with captured network data and a failing CDP disable command
    const send = jest.fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('debugger detached'));
    const capture = new NetworkCapture({ isAttached: () => true, send });
    await capture.enable(7, jest.fn());
    if (!eventListener) throw new Error('debugger event listener was not registered');
    eventListener(
      { tabId: 7 },
      'Network.requestWillBeSent',
      { requestId: 'req-1', request: { url: 'https://example.com', method: 'GET' } },
    );

    // When disabling the tab fails at the CDP boundary
    const disabling = capture.disable(7);

    // Then local listener and cache cleanup still completes
    await expect(disabling).rejects.toThrow('debugger detached');
    expect(chrome.debugger.onEvent.removeListener).toHaveBeenCalledWith(eventListener);
    expect(capture.query(7, {})).toEqual([]);
  });

  it('disposes one tab or every tab without sending debugger commands', async () => {
    // Given two tabs have active listeners and cached entries
    const capture = new NetworkCapture({
      isAttached: () => true,
      send: jest.fn().mockResolvedValue({}),
    });
    await capture.enable(7, jest.fn());
    const firstListener = eventListener;
    await capture.enable(8, jest.fn());

    // When one external detach and then global cleanup occur
    capture.disposeTab(7);
    capture.disposeAll();

    // Then every listener and cache entry is removed
    expect(chrome.debugger.onEvent.removeListener).toHaveBeenCalledTimes(2);
    expect(chrome.debugger.onEvent.removeListener).toHaveBeenCalledWith(firstListener);
    expect(capture.query(7, {})).toEqual([]);
    expect(capture.query(8, {})).toEqual([]);
  });

  it('enables network capture again after an external detach disposal', async () => {
    // Given network capture was enabled and externally disposed for a tab
    const send = jest.fn().mockResolvedValue({});
    const capture = new NetworkCapture({ isAttached: () => true, send });
    await capture.enable(7, jest.fn());
    capture.disposeTab(7);

    // When the same tab is attached and enabled again
    await capture.enable(7, jest.fn());

    // Then CDP and its event listener are both registered again
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(7, 'Network.enable');
    expect(chrome.debugger.onEvent.addListener).toHaveBeenCalledTimes(2);
  });
});
