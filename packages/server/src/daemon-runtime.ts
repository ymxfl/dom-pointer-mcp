import type { Server as HttpServer } from 'http';
import { createDaemonHttpServer } from './services/daemon-http';
import WebSocketService from './services/websocket-service';
import SharedStateService from './services/shared-state-service';
import ElementProcessor from './services/element-processor';
import ScreenshotStorageService from './services/screenshot-storage-service';
import messageHandler from './message-handler';

export type DaemonAddress = {
  readonly host: '127.0.0.1';
  readonly port: number;
};

export type DaemonRuntimeOptions = {
  readonly port: number;
  readonly onStopped: () => void;
};

function closeServer(server: HttpServer): Promise<void> {
  if (!server.listening) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error !== undefined) reject(error);
      else resolve();
    });
  });
}

export class DaemonRuntime {
  private readonly options: DaemonRuntimeOptions;

  private readonly httpServer: HttpServer;

  private readonly webSocketService: WebSocketService;

  private stopPromise: Promise<void> | null = null;

  constructor(options: DaemonRuntimeOptions) {
    this.options = options;
    let hasExtension = () => false;
    this.httpServer = createDaemonHttpServer({
      hasExtension: () => hasExtension(),
      onShutdown: () => this.stop(),
    });
    this.webSocketService = new WebSocketService(this.httpServer);
    hasExtension = () => this.webSocketService.hasExtension();

    const sharedState = new SharedStateService();
    const elementProcessor = new ElementProcessor();
    const screenshotStorage = new ScreenshotStorageService();
    this.webSocketService.registerMessageHandler((type, data, respond) => messageHandler(
      type,
      data,
      respond,
      { sharedState, elementProcessor, screenshotStorage },
    ));
  }

  public async start(): Promise<DaemonAddress> {
    this.webSocketService.start();
    await new Promise<void>((resolve, reject) => {
      this.httpServer.once('error', reject);
      this.httpServer.listen(this.options.port, '127.0.0.1', resolve);
    });
    const address = this.httpServer.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Daemon did not bind to an IP address');
    }
    return { host: '127.0.0.1', port: address.port };
  }

  public stop(): Promise<void> {
    if (this.stopPromise !== null) return this.stopPromise;
    this.stopPromise = this.performStop();
    return this.stopPromise;
  }

  private async performStop(): Promise<void> {
    await this.webSocketService.stop();
    await closeServer(this.httpServer);
    this.options.onStopped();
  }
}
