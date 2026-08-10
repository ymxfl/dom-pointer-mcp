import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import {
  executeBrowserArgv,
  renderBrowserExecution,
  type BrowserCommandSender,
} from '../browser';

class RecordingSender implements BrowserCommandSender {
  public readonly commands: BrowserCommand[] = [];

  public constructor(private readonly execute: (command: BrowserCommand) => Promise<unknown>) {}

  public async send(command: BrowserCommand): Promise<unknown> {
    this.commands.push(command);
    return this.execute(command);
  }
}

describe('browser command execution', () => {
  it('returns stable JSON errors and localizes only human output', async () => {
    // Given
    const sender = new RecordingSender(async () => undefined);

    // When
    const zh = await executeBrowserArgv(['navigate', '--json'], { sender });
    const enText = renderBrowserExecution(zh, 'en');

    // Then
    expect(zh).toEqual({
      exitCode: 2,
      json: true,
      output: {
        ok: false,
        errorType: 'args',
        code: 'invalid-arity',
        message: 'navigate expects exactly 1 positional argument',
        parameters: { action: 'navigate', expected: 1, actual: 0 },
      },
    });
    expect(JSON.parse(enText)).toEqual(zh.output);
  });

  it('renders typed argument errors in Chinese and English', async () => {
    // Given
    const sender = new RecordingSender(async () => undefined);

    // When
    const execution = await executeBrowserArgv(['dialog', 'maybe'], { sender });

    // Then
    expect(renderBrowserExecution(execution, 'zh')).toMatch(/必须是 accept 或 dismiss/u);
    expect(renderBrowserExecution(execution, 'en')).toBe(
      'Error: dialog must be one of: accept, dismiss',
    );
    expect(sender.commands).toEqual([]);
  });

  it('keeps underlying browser details separate from the stable English message', async () => {
    // Given
    const sender = new RecordingSender(async () => { throw new Error('CDP 原始错误'); });

    // When
    const execution = await executeBrowserArgv(['tabs', '--json'], { sender });

    // Then
    expect(execution.output).toEqual({
      ok: false,
      errorType: 'browser',
      code: 'command-failed',
      message: 'Browser command failed',
      detail: 'CDP 原始错误',
    });
  });

  it('writes screenshot bytes to the requested file', async () => {
    // Given
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'browser-shot-'));
    const outputPath = path.join(directory, 'shot.png');
    const sender = new RecordingSender(async () => ({ dataBase64: Buffer.from('png').toString('base64') }));

    // When
    const execution = await executeBrowserArgv(['screenshot', '--path', outputPath], { sender });

    // Then
    expect(execution.output).toEqual({ ok: true, result: { saved: outputPath } });
    await expect(fs.readFile(outputPath, 'utf8')).resolves.toBe('png');
  });

  it('loads run code from a file and sends the shared run action', async () => {
    // Given
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'browser-run-'));
    const scriptPath = path.join(directory, 'script.js');
    await fs.writeFile(scriptPath, 'return document.title;');
    const sender = new RecordingSender(async () => 'Title');

    // When
    const execution = await executeBrowserArgv(['run', '--file', scriptPath], { sender });

    // Then
    expect(sender.commands[0]).toMatchObject({ action: 'run', args: { code: 'return document.title;' } });
    expect(execution.output).toEqual({ ok: true, result: 'Title' });
  });

  it('plays steps with inherited tab and timeout and reports partial failure', async () => {
    // Given
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'browser-play-'));
    const casePath = path.join(directory, 'case.json');
    await fs.writeFile(casePath, JSON.stringify({
      tabId: 8,
      steps: [
        { action: 'navigate', args: { url: 'https://example.com' }, timeoutMs: 900 },
        { action: 'click', args: { selector: '#missing' }, tabId: 9 },
      ],
    }));
    const sender = new RecordingSender(async (command) => {
      if (command.action === 'click') throw new Error('Element not found');
      return { url: 'https://example.com' };
    });

    // When
    const execution = await executeBrowserArgv(['play', '--file', casePath, '--timeout', '2'], { sender });

    // Then
    expect(sender.commands).toEqual([
      expect.objectContaining({ action: 'navigate', tabId: 8, timeoutMs: 900 }),
      expect.objectContaining({ action: 'click', tabId: 9, timeoutMs: 2000 }),
    ]);
    expect(execution).toMatchObject({
      exitCode: 3,
      output: {
        ok: false,
        errorType: 'browser',
        result: { steps: 1, results: [{ index: 0, action: 'navigate' }] },
      },
    });
  });

  it('saves record-stop output and forwards raw mode', async () => {
    // Given
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'browser-record-'));
    const casePath = path.join(directory, 'recorded.json');
    const spec = { name: 'Recorded', steps: [{ action: 'click', args: { selector: '#save' } }] };
    const sender = new RecordingSender(async () => spec);

    // When
    const execution = await executeBrowserArgv(
      ['record-stop', '--file', casePath, '--raw'],
      { sender },
    );

    // Then
    expect(sender.commands[0]).toMatchObject({ action: 'record-stop', args: { raw: true } });
    expect(execution.output).toEqual({ ok: true, result: { saved: casePath, steps: 1 } });
    await expect(fs.readFile(casePath, 'utf8')).resolves.toContain('"click"');

    const playback = await executeBrowserArgv(['play', '--file', casePath], { sender });
    expect(playback.output).toMatchObject({ ok: true, result: { steps: 1 } });
    expect(sender.commands[1]).toMatchObject({ action: 'click', args: { selector: '#save' } });
  });

  it('saves, prints, and plays the transformed record-stop result', async () => {
    // Given
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'browser-record-optimized-'));
    const casePath = path.join(directory, 'recorded.json');
    const spec = {
      name: 'Recorded',
      steps: [{ action: 'evaluate', timeoutMs: 300_000, args: { expression: 'document.title' } }],
      rawSteps: [{ action: 'click', args: { selector: '#save', x: 10, y: 20 } }],
    };
    const sender = new RecordingSender(async () => spec);

    // When
    const saved = await executeBrowserArgv(['record-stop', '--file', casePath], { sender });
    const printed = await executeBrowserArgv(['record-stop'], { sender });
    const playback = await executeBrowserArgv(['play', '--file', casePath], { sender });

    // Then
    expect(saved.output).toEqual({ ok: true, result: { saved: casePath, steps: 1 } });
    await expect(fs.readFile(casePath, 'utf8')).resolves.toBe(`${JSON.stringify(spec, null, 2)}\n`);
    expect(JSON.parse(renderBrowserExecution(printed, 'en'))).toEqual(spec);
    expect(playback.output).toMatchObject({ ok: true, result: { steps: 1 } });
    expect(sender.commands[2]).toMatchObject({
      action: 'evaluate', timeoutMs: 300_000, args: { expression: 'document.title' },
    });
  });
});
