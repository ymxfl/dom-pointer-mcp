import type { Language } from './runtime/config-store';
import {
  boundLogLineCount,
  getDaemonLifecycle,
  type DaemonLifecycle,
  type DaemonLogsResult,
  type DaemonStartResult,
  type DaemonStatusResult,
  type DaemonStopResult,
} from './services/daemon-lifecycle';

export type DaemonCommandResult =
  | DaemonStartResult
  | DaemonStatusResult
  | DaemonStopResult
  | DaemonLogsResult;

export type DaemonCommandService = DaemonLifecycle;

export type DaemonCommands = {
  readonly start: () => Promise<DaemonStartResult>;
  readonly status: () => Promise<DaemonStatusResult>;
  readonly stop: () => Promise<DaemonStopResult>;
  readonly restart: () => Promise<DaemonStartResult>;
  readonly logs: (lineCount?: number) => Promise<DaemonLogsResult>;
};

function assertNever(value: never): never {
  throw new Error(`Unexpected daemon result: ${JSON.stringify(value)}`);
}

export function createDaemonCommands(
  service: DaemonCommandService = getDaemonLifecycle(),
): DaemonCommands {
  return {
    start: () => service.start(),
    status: () => service.status(),
    stop: () => service.stop(),
    restart: () => service.restart(),
    logs: (lineCount = 100) => service.logs(boundLogLineCount(lineCount)),
  };
}

function renderStart(result: DaemonStartResult, language: Language): string {
  if (result.command === 'restart') {
    return language === 'zh'
      ? `守护进程已重启（PID ${result.pid}，端口 ${result.port}，版本 ${result.version}）`
      : `Daemon restarted (PID ${result.pid}, port ${result.port}, version ${result.version})`;
  }
  switch (result.action) {
    case 'started':
      return language === 'zh'
        ? `守护进程已启动（PID ${result.pid}，端口 ${result.port}，版本 ${result.version}）`
        : `Daemon started (PID ${result.pid}, port ${result.port}, version ${result.version})`;
    case 'already-running':
      return language === 'zh'
        ? `守护进程已在运行（PID ${result.pid}，端口 ${result.port}，版本 ${result.version}）`
        : `Daemon already running (PID ${result.pid}, port ${result.port}, version ${result.version})`;
    case 'restarted':
      return language === 'zh'
        ? `检测到旧版本并已重启（PID ${result.pid}，端口 ${result.port}，版本 ${result.version}）`
        : `Stale daemon restarted (PID ${result.pid}, port ${result.port}, version ${result.version})`;
    default:
      return assertNever(result.action);
  }
}

function renderStatus(result: DaemonStatusResult, language: Language): string {
  if (!result.running) {
    return language === 'zh'
      ? `守护进程未运行（端口 ${result.port}）`
      : `Daemon is not running (port ${result.port})`;
  }
  let extension: string;
  if (language === 'zh') extension = result.extensionConnected ? '已连接' : '未连接';
  else extension = result.extensionConnected ? 'connected' : 'disconnected';
  return language === 'zh'
    ? `守护进程运行中（PID ${result.pid}，端口 ${result.port}，版本 ${result.version}，扩展${extension}）`
    : `Daemon running (PID ${result.pid}, port ${result.port}, version ${result.version}, extension ${extension})`;
}

function renderStop(result: DaemonStopResult, language: Language): string {
  if (result.action === 'already-stopped') {
    return language === 'zh'
      ? `守护进程已停止（端口 ${result.port}）`
      : `Daemon already stopped (port ${result.port})`;
  }
  return language === 'zh'
    ? `守护进程已停止（PID ${result.pid}，端口 ${result.port}）`
    : `Daemon stopped (PID ${result.pid}, port ${result.port})`;
}

export function renderDaemonResult(result: DaemonCommandResult, language: Language): string {
  switch (result.command) {
    case 'start':
    case 'restart':
      return renderStart(result, language);
    case 'status':
      return renderStatus(result, language);
    case 'stop':
      return renderStop(result, language);
    case 'logs':
      if (result.lines.length > 0) return result.lines.join('\n');
      return language === 'zh'
        ? `暂无守护进程日志（${result.logPath}）`
        : `No daemon logs yet (${result.logPath})`;
    default:
      return assertNever(result);
  }
}
