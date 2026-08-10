import type { Language } from '../runtime/config-store';
import {
  createDaemonCommands,
  renderDaemonResult,
  type DaemonCommandService,
} from '../daemon-commands';

const service: DaemonCommandService = {
  start: async () => ({
    ok: true, command: 'start', action: 'started', port: 3210, pid: 44, version: '1.8.0',
  }),
  status: async () => ({
    ok: true,
    command: 'status',
    running: true,
    port: 3210,
    pid: 44,
    version: '1.8.0',
    extensionConnected: false,
    uptime: 5,
  }),
  stop: async () => ({
    ok: true, command: 'stop', action: 'stopped', port: 3210, pid: 44,
  }),
  restart: async () => ({
    ok: true, command: 'restart', action: 'restarted', port: 3210, pid: 45, version: '1.8.0',
  }),
  logs: async () => ({
    ok: true, command: 'logs', logPath: '/tmp/daemon.log', lines: ['one', 'two'],
  }),
};

describe('daemon commands', () => {
  it('bounds requested log lines before calling the lifecycle service', async () => {
    // Given
    let requestedLines = 0;
    const commands = createDaemonCommands({
      ...service,
      logs: async (lineCount) => {
        requestedLines = lineCount;
        return service.logs(lineCount);
      },
    });

    // When
    await commands.logs(50_000);

    // Then
    expect(requestedLines).toBe(1_000);
  });

  it.each<[Language, string]>([
    ['zh', '守护进程已启动（PID 44，端口 3210，版本 1.8.0）'],
    ['en', 'Daemon started (PID 44, port 3210, version 1.8.0)'],
  ])('renders start results in %s', async (language, expected) => {
    // Given / When
    const result = await createDaemonCommands(service).start();

    // Then
    expect(renderDaemonResult(result, language)).toBe(expected);
  });

  it.each<[Language, string]>([
    ['zh', 'one\ntwo'],
    ['en', 'one\ntwo'],
  ])('renders logs in %s without changing content', async (language, expected) => {
    // Given / When
    const result = await createDaemonCommands(service).logs(2);

    // Then
    expect(renderDaemonResult(result, language)).toBe(expected);
  });
});
