import { BROWSER_ACTIONS } from '@dom-pointer-mcp/shared/types';
import { BrowserActionRunner, SUPPORTED_BROWSER_ACTIONS } from '../../services/browser-action-runner';

describe('BrowserActionRunner', () => {
  it('implements the complete shared browser action registry', () => {
    // Given the approved shared protocol actions
    // When extension action support is enumerated
    // Then no action is omitted or privately added
    expect(SUPPORTED_BROWSER_ACTIONS).toEqual(BROWSER_ACTIONS);
  });

  it('plays approved steps in order and correlates the outcome', async () => {
    // Given an attached tab and two playback steps
    const send = jest.fn().mockResolvedValue({});
    const runner = new BrowserActionRunner(
      {
        isAttached: () => true,
        attach: jest.fn().mockResolvedValue(undefined),
        detach: jest.fn().mockResolvedValue(undefined),
        send,
      },
      {
        enable: jest.fn().mockResolvedValue(undefined),
        disable: jest.fn().mockResolvedValue(undefined),
        query: jest.fn().mockReturnValue([]),
        getBody: jest.fn().mockResolvedValue({ body: '', base64: false }),
        getRequestBody: jest.fn().mockResolvedValue({ requestBody: '' }),
      },
      { isSessionTab: () => true, onNetworkEntry: jest.fn() },
    );

    // When playback runs
    const outcome = await runner.run({
      requestId: 'play-1',
      action: 'play',
      tabId: 9,
      args: {
        steps: [
          { action: 'insert', args: { text: 'hello' } },
          { action: 'press', args: { key: 'Enter' } },
        ],
      },
    });

    // Then each step succeeds in wire order
    expect(outcome).toMatchObject({
      success: true,
      result: {
        steps: 2,
        results: [
          { index: 0, action: 'insert' },
          { index: 1, action: 'press' },
        ],
      },
    });
    expect(send.mock.calls.map((call) => call[1])).toEqual([
      'Input.insertText',
      'Input.dispatchKeyEvent',
      'Input.dispatchKeyEvent',
    ]);
  });

  it('records page actions and returns network bodies', async () => {
    // Given recorder evaluation and network response data are available
    const send = jest.fn().mockResolvedValue({ result: { value: { recording: true } } });
    const getBody = jest.fn().mockResolvedValue({ body: 'response', base64: false });
    const getRequestBody = jest.fn().mockResolvedValue({ requestBody: 'request' });
    const runner = new BrowserActionRunner(
      {
        isAttached: () => true,
        attach: jest.fn().mockResolvedValue(undefined),
        detach: jest.fn().mockResolvedValue(undefined),
        send,
      },
      {
        enable: jest.fn().mockResolvedValue(undefined),
        disable: jest.fn().mockResolvedValue(undefined),
        query: jest.fn().mockReturnValue([]),
        getBody,
        getRequestBody,
      },
      { isSessionTab: () => true, onNetworkEntry: jest.fn() },
    );

    // When recording starts and a captured request body is retrieved
    const recording = await runner.run({
      requestId: 'record-1', action: 'record-start', tabId: 9,
    });
    const network = await runner.run({
      requestId: 'network-1',
      action: 'network-get',
      tabId: 9,
      args: { reqId: 'request-1', body: true, needRequestBody: true },
    });

    // Then the recorder is injected and both network bodies are returned
    expect(recording).toMatchObject({ success: true, result: { recording: true } });
    expect(send).toHaveBeenCalledWith(
      9,
      'Runtime.evaluate',
      expect.objectContaining({ expression: expect.stringContaining('__domPointerRecorder') }),
    );
    expect(network).toEqual({
      success: true,
      result: { body: 'response', base64: false, requestBody: 'request' },
    });
  });

  it('sends evaluate to CDP once when page execution throws', async () => {
    // Given Runtime.evaluate reports a page exception
    const send = jest.fn().mockResolvedValue({
      exceptionDetails: { text: 'evaluation failed' },
    });
    const runner = new BrowserActionRunner(
      {
        isAttached: () => true,
        attach: jest.fn().mockResolvedValue(undefined),
        detach: jest.fn().mockResolvedValue(undefined),
        send,
      },
      {
        enable: jest.fn().mockResolvedValue(undefined),
        disable: jest.fn().mockResolvedValue(undefined),
        query: jest.fn().mockReturnValue([]),
        getBody: jest.fn().mockResolvedValue({ body: '', base64: false }),
        getRequestBody: jest.fn().mockResolvedValue({ requestBody: '' }),
      },
      { isSessionTab: () => true, onNetworkEntry: jest.fn() },
    );

    // When the evaluate command runs
    const outcome = await runner.run({
      requestId: 'evaluate-1',
      action: 'evaluate',
      tabId: 9,
      args: { expression: 'throw new Error("failed")' },
    });

    // Then the failure is returned without retrying the CDP command
    expect(outcome).toEqual({ success: false, error: 'evaluation failed' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(9, 'Runtime.evaluate', {
      expression: 'throw new Error("failed")',
      returnByValue: true,
      awaitPromise: true,
    });
  });

  it('returns raw recording steps or one executable macro', async () => {
    // Given
    const rawSpec = {
      name: 'Recorded',
      url: 'https://example.com',
      steps: [
        { action: 'sleep', args: { ms: 400 } },
        {
          action: 'click',
          args: {
            selector: '#save', x: 20, y: 30, text: 'Save',
          },
        },
        { action: 'press', args: { key: 'Enter' } },
      ],
    };
    const send = jest.fn().mockResolvedValue({ result: { value: rawSpec } });
    const runner = new BrowserActionRunner(
      {
        isAttached: () => true,
        attach: jest.fn().mockResolvedValue(undefined),
        detach: jest.fn().mockResolvedValue(undefined),
        send,
      },
      {
        enable: jest.fn().mockResolvedValue(undefined),
        disable: jest.fn().mockResolvedValue(undefined),
        query: jest.fn().mockReturnValue([]),
        getBody: jest.fn().mockResolvedValue({ body: '', base64: false }),
        getRequestBody: jest.fn().mockResolvedValue({ requestBody: '' }),
      },
      { isSessionTab: () => true, onNetworkEntry: jest.fn() },
    );

    // When
    const raw = await runner.run({
      requestId: 'raw-1', action: 'record-stop', tabId: 9, args: { raw: true },
    });
    const optimized = await runner.run({
      requestId: 'optimized-1', action: 'record-stop', tabId: 9, args: { raw: false },
    });

    // Then
    expect(raw).toEqual({ success: true, result: rawSpec });
    expect(optimized).toMatchObject({
      success: true,
      result: {
        name: rawSpec.name,
        url: rawSpec.url,
        rawSteps: rawSpec.steps,
        steps: [{ action: 'evaluate', args: { expression: expect.any(String) } }],
      },
    });
  });
});
