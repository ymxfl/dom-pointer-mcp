export type DaemonStatus = {
  readonly pid: number;
  readonly version: string;
  readonly extensionConnected: boolean;
  readonly uptime: number;
};

export type DaemonClient = {
  readonly status: (port: number) => Promise<DaemonStatus | null>;
  readonly shutdown: (port: number) => Promise<void>;
};

export type DaemonRequest = (url: string, init: RequestInit) => Promise<Response>;

export type DaemonClientOptions = {
  readonly request?: DaemonRequest;
  readonly timeoutMilliseconds?: number;
};

export class DaemonProtocolError extends Error {
  public readonly name = 'DaemonProtocolError';

  public constructor(readonly reason: string) {
    super(`Invalid daemon response: ${reason}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStatus(value: unknown): DaemonStatus {
  if (!isRecord(value) || value.ok !== true) throw new DaemonProtocolError('status is not ok');
  if (typeof value.pid !== 'number' || !Number.isInteger(value.pid)) {
    throw new DaemonProtocolError('pid is not an integer');
  }
  if (typeof value.version !== 'string') throw new DaemonProtocolError('version is not a string');
  if (typeof value.extensionConnected !== 'boolean') {
    throw new DaemonProtocolError('extensionConnected is not a boolean');
  }
  if (typeof value.uptime !== 'number' || !Number.isFinite(value.uptime)) {
    throw new DaemonProtocolError('uptime is not finite');
  }
  return {
    pid: value.pid,
    version: value.version,
    extensionConnected: value.extensionConnected,
    uptime: value.uptime,
  };
}

function isUnavailableError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (typeof error !== 'object' || error === null || !('name' in error)) return false;
  return error.name === 'TypeError'
    || error.name === 'AbortError'
    || error.name === 'TimeoutError';
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new DaemonProtocolError(`HTTP ${response.status}`);
  return response.json();
}

export function createDaemonClient(options: DaemonClientOptions = {}): DaemonClient {
  const request = options.request ?? ((url, init) => fetch(url, init));
  const timeoutMilliseconds = options.timeoutMilliseconds ?? 1_000;
  const requestDaemon = async (
    port: number,
    pathname: '/status' | '/shutdown',
    method: 'GET' | 'POST',
  ): Promise<unknown> => readJson(await request(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: { 'X-Dom-Pointer': 'cli' },
    signal: AbortSignal.timeout(timeoutMilliseconds),
  }));

  return {
    async status(port): Promise<DaemonStatus | null> {
      try {
        return parseStatus(await requestDaemon(port, '/status', 'GET'));
      } catch (error) {
        if (isUnavailableError(error)) return null;
        throw error;
      }
    },
    async shutdown(port): Promise<void> {
      const value = await requestDaemon(port, '/shutdown', 'POST');
      if (!isRecord(value) || value.ok !== true) {
        throw new DaemonProtocolError('shutdown is not ok');
      }
    },
  };
}
