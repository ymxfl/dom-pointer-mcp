import type { BrowserCommand } from '@dom-pointer-mcp/shared/types';
import type { DebuggerClient } from './browser-action-types';
import { field } from './browser-action-types';
import { BrowserInputError } from './browser-input-error';

type PointerTarget = Extract<BrowserCommand, { readonly action: 'click' }>['args'];

type Point = { readonly x: number; readonly y: number };

export class BrowserInputActions {
  constructor(private readonly debuggerClient: DebuggerClient) {}

  async run(command: BrowserCommand, tabId: number): Promise<unknown> {
    switch (command.action) {
      case 'click':
        return this.click(tabId, command.args);
      case 'hover':
        return this.hover(tabId, command.args);
      case 'type':
        await this.click(tabId, { selector: command.args.selector });
        await this.press(
          tabId,
          'a',
          /Mac|iPhone|iPad/u.test(navigator.platform) ? 4 : 2,
        );
        await this.debuggerClient.send(tabId, 'Input.insertText', { text: command.args.text });
        return { typed: command.args.selector };
      case 'insert':
        await this.debuggerClient.send(tabId, 'Input.insertText', { text: command.args.text });
        return { inserted: command.args.text.length };
      case 'paste':
        return this.paste(tabId);
      case 'press':
        return this.press(tabId, command.args.key, command.args.modifiers ?? 0);
      case 'scroll':
        await this.debuggerClient.send(tabId, 'Input.dispatchMouseEvent', {
          type: 'mouseWheel',
          x: 10,
          y: 10,
          deltaX: command.args.dx ?? 0,
          deltaY: command.args.dy ?? 600,
        });
        return { dx: command.args.dx ?? 0, dy: command.args.dy ?? 600 };
      case 'waitfor':
        return this.waitFor(tabId, command.args.selector, command.args.timeoutMs ?? 10_000);
      case 'upload':
        return this.upload(tabId, command.args);
      case 'emulate':
        if (command.args.reset) {
          await this.debuggerClient.send(tabId, 'Emulation.clearDeviceMetricsOverride');
          return { reset: true };
        }
        await this.debuggerClient.send(tabId, 'Emulation.setDeviceMetricsOverride', {
          width: command.args.width,
          height: command.args.height,
          deviceScaleFactor: command.args.dsf ?? 0,
          mobile: command.args.mobile ?? false,
        });
        return { width: command.args.width, height: command.args.height };
      case 'dialog':
        await this.debuggerClient.send(tabId, 'Page.enable');
        await this.debuggerClient.send(tabId, 'Page.handleJavaScriptDialog', {
          accept: command.args.accept ?? true,
          promptText: command.args.text,
        });
        return { dialog: command.args.accept === false ? 'dismiss' : 'accept' };
      default:
        throw new BrowserInputError(`Unsupported input action: ${command.action}`);
    }
  }

  private async click(tabId: number, target: PointerTarget): Promise<unknown> {
    const point = await this.resolvePoint(tabId, target);
    await this.debuggerClient.send(tabId, 'Input.dispatchMouseEvent', {
      type: 'mousePressed', ...point, button: 'left', clickCount: 1,
    });
    await this.debuggerClient.send(tabId, 'Input.dispatchMouseEvent', {
      type: 'mouseReleased', ...point, button: 'left', clickCount: 1,
    });
    return { clicked: 'selector' in target ? target.selector : point };
  }

  private async hover(tabId: number, target: PointerTarget): Promise<unknown> {
    const point = await this.resolvePoint(tabId, target);
    await this.debuggerClient.send(tabId, 'Input.dispatchMouseEvent', {
      type: 'mouseMoved', ...point,
    });
    return { hovered: 'selector' in target ? target.selector : point };
  }

  private async resolvePoint(tabId: number, target: PointerTarget): Promise<Point> {
    if ('x' in target && typeof target.x === 'number' && typeof target.y === 'number') {
      return { x: target.x, y: target.y };
    }
    if (!('selector' in target) || typeof target.selector !== 'string') {
      throw new BrowserInputError('Pointer target is missing');
    }
    await this.debuggerClient.send(tabId, 'DOM.enable');
    const documentResult = await this.debuggerClient.send(tabId, 'DOM.getDocument');
    const root = field(documentResult, 'root');
    const rootNodeId = field(root, 'nodeId');
    if (typeof rootNodeId !== 'number') throw new BrowserInputError('DOM root is unavailable');
    const queryResult = await this.debuggerClient.send(tabId, 'DOM.querySelector', {
      nodeId: rootNodeId,
      selector: target.selector,
    });
    const nodeId = field(queryResult, 'nodeId');
    if (typeof nodeId !== 'number' || nodeId === 0) {
      throw new BrowserInputError(`Element not found: ${target.selector}`);
    }
    await this.debuggerClient.send(tabId, 'DOM.scrollIntoViewIfNeeded', { nodeId });
    const quadResult = await this.debuggerClient.send(tabId, 'DOM.getContentQuads', { nodeId });
    const quads = field(quadResult, 'quads');
    if (!Array.isArray(quads) || !Array.isArray(quads[0])) {
      throw new BrowserInputError(`Element is not visible: ${target.selector}`);
    }
    const quad = quads[0].filter((value): value is number => typeof value === 'number');
    if (quad.length < 8) throw new BrowserInputError(`Element geometry is invalid: ${target.selector}`);
    return { x: (quad[0] + quad[4]) / 2, y: (quad[1] + quad[5]) / 2 };
  }

  private async paste(tabId: number): Promise<unknown> {
    const modifier = /Mac|iPhone|iPad/u.test(navigator.platform) ? 4 : 2;
    await this.press(tabId, 'v', modifier);
    return { pasted: true };
  }

  private async press(tabId: number, key: string, modifiers: number): Promise<unknown> {
    const upper = key.length === 1 ? key.toUpperCase() : key;
    const keyData = key.length === 1
      ? {
        key: upper,
        code: `Key${upper}`,
        windowsVirtualKeyCode: upper.charCodeAt(0),
        nativeVirtualKeyCode: upper.charCodeAt(0),
        modifiers,
      }
      : { key, code: key, modifiers };
    await this.debuggerClient.send(tabId, 'Input.dispatchKeyEvent', { type: 'keyDown', ...keyData });
    await this.debuggerClient.send(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', ...keyData });
    return { key };
  }

  private async waitFor(tabId: number, selector: string, timeoutMs: number): Promise<unknown> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const result = await this.debuggerClient.send(tabId, 'Runtime.evaluate', {
        expression: `Boolean(document.querySelector(${JSON.stringify(selector)}))`,
        returnByValue: true,
      });
      if (field(field(result, 'result'), 'value') === true) return { found: selector };
      await new Promise<void>((resolve) => { setTimeout(resolve, 100); });
    }
    throw new BrowserInputError(`Wait timed out: ${selector}`);
  }

  private async upload(
    tabId: number,
    args: Extract<BrowserCommand, { action: 'upload' }>['args'],
  ): Promise<unknown> {
    await this.debuggerClient.send(tabId, 'DOM.enable');
    const documentResult = await this.debuggerClient.send(tabId, 'DOM.getDocument');
    const rootNodeId = field(field(documentResult, 'root'), 'nodeId');
    if (typeof rootNodeId !== 'number') throw new BrowserInputError('DOM root is unavailable');
    const queryResult = await this.debuggerClient.send(tabId, 'DOM.querySelector', {
      nodeId: rootNodeId,
      selector: args.selector,
    });
    const nodeId = field(queryResult, 'nodeId');
    if (typeof nodeId !== 'number' || nodeId === 0) {
      throw new BrowserInputError(`Element not found: ${args.selector}`);
    }
    const files = args.files ?? [args.file];
    await this.debuggerClient.send(tabId, 'DOM.setFileInputFiles', { nodeId, files });
    return { uploaded: files };
  }
}
