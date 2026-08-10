export type NetworkEntry = {
  readonly reqId: string;
  readonly url?: string;
  readonly method?: string;
  readonly status?: number;
  readonly type?: string;
  readonly mimeType?: string;
  readonly requestBody?: string;
  readonly hasRequestBody?: boolean;
  readonly startedAt?: number;
  readonly finishedAt?: number;
};

export type BrowserEvent = {
  readonly tabId: number;
  readonly kind: 'network';
  readonly entry: NetworkEntry;
};
