export type BrowserBridgeErrorKind =
  | 'bridge-unreachable'
  | 'extension-not-connected'
  | 'cmd-timeout-before-ack'
  | 'cmd-timeout-server'
  | 'cmd-timeout';

export class BrowserBridgeError extends Error {
  public readonly name = 'BrowserBridgeError';

  public constructor(
    public readonly kind: BrowserBridgeErrorKind,
    public readonly retryable: boolean,
    public readonly detail?: string,
  ) {
    super({
      'bridge-unreachable': 'DOM Pointer daemon is unreachable',
      'extension-not-connected': 'Browser extension is not connected',
      'cmd-timeout-before-ack': 'Browser command acknowledgement timed out',
      'cmd-timeout-server': 'Browser command failed in the daemon',
      'cmd-timeout': 'Browser command timed out',
    }[kind]);
  }
}
