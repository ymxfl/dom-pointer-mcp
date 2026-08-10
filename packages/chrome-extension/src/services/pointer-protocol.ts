import {
  BROWSER_ACTIONS,
  PointerMessageType,
  type BrowserAction,
  type BrowserCommand,
} from '@dom-pointer-mcp/shared/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBrowserCommand(value: unknown): value is BrowserCommand {
  if (!isRecord(value) || typeof value.requestId !== 'string') return false;
  if (typeof value.action !== 'string') return false;
  return BROWSER_ACTIONS.some((action: BrowserAction) => action === value.action);
}

export function parseBrowserCommand(raw: unknown): BrowserCommand | null {
  let message: unknown;
  try {
    message = JSON.parse(String(raw));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (!isRecord(message) || message.type !== PointerMessageType.BROWSER_CMD) return null;
  return isBrowserCommand(message.data) ? message.data : null;
}

export function protocolMessage(type: PointerMessageType, data: unknown): string {
  return JSON.stringify({ type, data, timestamp: Date.now() });
}
