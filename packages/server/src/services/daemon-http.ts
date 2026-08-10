import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from 'http';
import logger from '../logger';
import serverVersion from '../version';
import { isAllowedExtensionOrigin } from './extension-identity';

const CLI_HEADER = 'x-dom-pointer';

export type DaemonHttpDependencies = {
  readonly hasExtension: () => boolean;
  readonly onShutdown: () => Promise<void>;
};

function sendJson(
  response: ServerResponse,
  statusCode: number,
  body: unknown,
  headers: Readonly<Record<string, string>> = {},
): void {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json',
    ...headers,
  });
  response.end(JSON.stringify(body));
}

function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  dependencies: DaemonHttpDependencies,
): void {
  const originHeader = request.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');

  if (origin !== undefined && !isAllowedExtensionOrigin(origin)) {
    sendJson(response, 403, { ok: false, error: 'cross-origin blocked' });
    return;
  }

  if (request.method === 'GET' && pathname === '/ping') {
    if (!isAllowedExtensionOrigin(origin)) {
      sendJson(response, 403, { ok: false, error: 'extension origin required' });
      return;
    }
    sendJson(response, 200, { ok: true }, { 'Access-Control-Allow-Origin': origin });
    return;
  }

  if (request.headers[CLI_HEADER] === undefined) {
    sendJson(response, 403, { ok: false, error: 'missing X-Dom-Pointer header' });
    return;
  }

  if (request.method === 'GET' && pathname === '/status') {
    sendJson(response, 200, {
      ok: true,
      pid: process.pid,
      version: serverVersion,
      extensionConnected: dependencies.hasExtension(),
      uptime: process.uptime(),
    });
    return;
  }

  if (request.method === 'POST' && pathname === '/shutdown') {
    sendJson(response, 200, { ok: true });
    response.once('finish', () => {
      dependencies.onShutdown().catch((error) => {
        logger.error('Daemon shutdown failed:', error);
      });
    });
    return;
  }

  sendJson(response, 404, { ok: false, error: 'not found' });
}

export function createDaemonHttpServer(
  dependencies: DaemonHttpDependencies,
): HttpServer {
  return createServer((request, response) => {
    try {
      handleRequest(request, response, dependencies);
    } catch (error) {
      logger.error('Daemon HTTP handler failed:', error);
      if (!response.headersSent) sendJson(response, 500, { ok: false, error: 'internal error' });
      else response.end();
    }
  });
}
