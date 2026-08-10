import { BROWSER_ACTIONS, PointerMessageType } from '@dom-pointer-mcp/shared/types';

describe('portable browser protocol', () => {
  it('exports every accepted browser action when consumers enumerate the contract', () => {
    // Given the shared protocol action registry
    // When a daemon, CLI, or extension enumerates supported actions
    // Then it observes the complete portable action set in wire order
    expect(BROWSER_ACTIONS).toEqual([
      'attach', 'detach', 'status', 'navigate', 'reload', 'back', 'forward',
      'content', 'snapshot', 'screenshot', 'evaluate', 'run', 'play',
      'record-start', 'record-stop', 'click', 'hover', 'type', 'insert', 'paste',
      'press', 'scroll', 'waitfor', 'upload', 'emulate', 'tabs', 'newtab',
      'closetab', 'dialog', 'network', 'network-get',
    ]);
  });

  it('keeps pointed messages while adding browser wire message names', () => {
    // Given consumers use the existing PointerMessageType value object
    // When browser protocol message names are read
    // Then old and new wire names remain available together
    expect(PointerMessageType.SELECTION_SENT).toBe('selection-sent');
    expect(PointerMessageType.HISTORY_GET_RESPONSE).toBe('history-get-response');
    expect(PointerMessageType.EXTENSION_HELLO).toBe('extension-hello');
    expect(PointerMessageType.PING).toBe('ping');
    expect(PointerMessageType.BROWSER_CMD).toBe('browser-cmd');
    expect(PointerMessageType.BROWSER_ACK).toBe('browser-ack');
    expect(PointerMessageType.BROWSER_RESULT).toBe('browser-result');
    expect(PointerMessageType.BROWSER_EVENT).toBe('browser-event');
  });
});
