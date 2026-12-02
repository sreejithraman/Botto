/** The socket the client speaks through; tests pass a fake. */
export interface Socket {
  send(text: string): void;
  close(): void;
  onMessage: ((text: string) => void) | null;
  onClose: (() => void) | null;
}

export interface HttpRequest {
  readonly method: string;
  readonly headers?: Record<string, string>;
  readonly body?: string | Uint8Array<ArrayBuffer>;
  readonly redirect?: "manual";
}

/** The cancellation events understood by core and by native AbortSignal. */
export interface RequestSignal {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

export interface HttpReply {
  readonly redirected?: boolean;
  readonly ok: boolean;
  readonly status: number;
  readonly type: string;
  readonly headers: { get(name: string): string | null };
  readonly body?: {
    cancel?(): Promise<void>;
    getReader?(): {
      read(): Promise<{ done: true } | { done: false; value: Uint8Array }>;
      cancel(): Promise<void>;
    };
  } | null;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}

/** Operations supplied by a service host. Binary encodings consume and return bytes. */
export interface Platform {
  randomUUID(): string;
  encodeBase64(bytes: Uint8Array): string;
  decodeBase64(text: string): Uint8Array;
  encodeUTF8(text: string): Uint8Array;
  decodeUTF8(bytes: Uint8Array): string;
  deepEqual(left: unknown, right: unknown): boolean;
  fetchWithTimeout(url: string, init: HttpRequest, timeoutMs: number, signal?: RequestSignal): Promise<HttpReply>;
  openSocket(origin: string, ticket: string): Promise<Socket>;
}
