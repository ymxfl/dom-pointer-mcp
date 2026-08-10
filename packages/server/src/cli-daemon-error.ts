import type { Language } from './runtime/config-store';

export type DaemonCliFailure = {
  readonly ok: false;
  readonly errorType: 'daemon';
  readonly message: 'Daemon command failed';
  readonly detail?: string;
  readonly port?: number;
  readonly logPath?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function normalizeDaemonFailure(error: unknown): DaemonCliFailure {
  const detail = error instanceof Error ? error.message : String(error);
  const fields = isRecord(error) ? error : {};
  const port = typeof fields.port === 'number' && Number.isFinite(fields.port)
    ? fields.port
    : undefined;
  const logPath = typeof fields.logPath === 'string' ? fields.logPath : undefined;
  return {
    ok: false,
    errorType: 'daemon',
    message: 'Daemon command failed',
    ...(detail.length === 0 ? {} : { detail }),
    ...(port === undefined ? {} : { port }),
    ...(logPath === undefined ? {} : { logPath }),
  };
}

export function renderDaemonFailure(failure: DaemonCliFailure, language: Language): string {
  const title = language === 'zh' ? '守护进程命令失败' : failure.message;
  let port = '';
  if (failure.port !== undefined) {
    port = language === 'zh' ? `；端口：${failure.port}` : `; port: ${failure.port}`;
  }
  let log = '';
  if (failure.logPath !== undefined) {
    log = language === 'zh'
      ? `；请检查日志：${failure.logPath}`
      : `; check log: ${failure.logPath}`;
  }
  let detail = '';
  if (failure.detail !== undefined) {
    detail = language === 'zh' ? `；详情：${failure.detail}` : `; detail: ${failure.detail}`;
  }
  return `${title}${port}${log}${detail}`;
}
