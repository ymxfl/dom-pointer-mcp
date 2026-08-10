import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import type { DebuggerClient } from './browser-action-types';
import { field, isRecord } from './browser-action-types';
import { RECORDER_START_EXPRESSION, RECORDER_STOP_EXPRESSION } from './browser-recorder-script';
import { optimizeRecordedSpec } from './browser-recording';
import { PageEvaluationError } from './page-evaluation-error';

export class BrowserPageActions {
  constructor(private readonly debuggerClient: DebuggerClient) {}

  async run(command: BrowserCommand, tabId: number): Promise<unknown> {
    switch (command.action) {
      case 'navigate':
        await this.debuggerClient.send(tabId, 'Page.enable');
        await this.debuggerClient.send(tabId, 'Page.navigate', { url: command.args.url });
        return { url: command.args.url };
      case 'reload':
        await this.debuggerClient.send(tabId, 'Page.enable');
        await this.debuggerClient.send(tabId, 'Page.reload');
        return { reloaded: tabId };
      case 'content':
        return this.evaluate(
          tabId,
          command.args.html
            ? 'document.documentElement.outerHTML'
            : 'document.body ? document.body.innerText : ""',
        );
      case 'snapshot': {
        await this.debuggerClient.send(tabId, 'DOM.enable');
        const result = await this.debuggerClient.send(
          tabId,
          'DOM.getDocument',
          { depth: -1, pierce: true },
        );
        return field(result, 'root') ?? null;
      }
      case 'screenshot': {
        const result = await this.debuggerClient.send(
          tabId,
          'Page.captureScreenshot',
          { format: 'png' },
        );
        return { dataBase64: field(result, 'data') };
      }
      case 'evaluate':
        return this.evaluate(tabId, command.args.expression);
      case 'run':
        return this.evaluate(tabId, `(async function(){\n${command.args.code}\n})()`);
      case 'record-start':
        return this.evaluate(tabId, RECORDER_START_EXPRESSION);
      case 'record-stop':
        return this.stopRecording(tabId, command.args.raw ?? false);
      default:
        throw new PageEvaluationError(`Unsupported page action: ${command.action}`);
    }
  }

  private async stopRecording(tabId: number, raw: boolean): Promise<unknown> {
    const result = await this.evaluate(tabId, RECORDER_STOP_EXPRESSION);
    return raw ? result : optimizeRecordedSpec(result);
  }

  private async evaluate(tabId: number, expression: string): Promise<unknown> {
    const result = await this.debuggerClient.send(tabId, 'Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    const exceptionDetails = field(result, 'exceptionDetails');
    if (isRecord(exceptionDetails)) {
      const { exception, text } = exceptionDetails;
      const description = field(exception, 'description');
      if (typeof description === 'string') throw new PageEvaluationError(description);
      if (typeof text === 'string') throw new PageEvaluationError(text);
      throw new PageEvaluationError('Page script execution failed');
    }
    return field(field(result, 'result'), 'value') ?? null;
  }
}
