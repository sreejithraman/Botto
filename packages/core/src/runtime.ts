// Host globals used by the extracted Desktop rules. The Expo adapter must
// supply or replace these before those rules can run on Hermes.
export interface WebAddress {
  protocol: string;
  hostname: string;
  port: string;
  search: string;
  readonly username: string;
  readonly password: string;
  readonly pathname: string;
  readonly hash: string;
  readonly origin: string;
  toString(): string;
}

export interface AbortSignal {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

interface Runtime {
  AbortController: new () => { signal: AbortSignal; abort(): void };
  console: { info(message: string): void };
  URL: new (address: string, base?: string) => WebAddress;
  URLSearchParams: new (query: string | Record<string, string>) => { get(key: string): string | null; toString(): string };
  TextEncoder: new () => { encode(value: string): Uint8Array };
  TextDecoder: new (label: string, options: { fatal: boolean }) => { decode(bytes: Uint8Array): string };
  crypto: { randomUUID(): string };
  atob(value: string): string;
  btoa(value: string): string;
  setTimeout(callback: () => void, milliseconds: number): number | { unref?(): void };
  clearTimeout(timer: unknown): void;
  queueMicrotask(callback: () => void): void;
  structuredClone<T>(value: T): T;
}

export const runtime = globalThis as unknown as Runtime;

export function parseAddress(address: string): WebAddress | undefined {
  try {
    return new runtime.URL(address);
  } catch {
    return undefined;
  }
}
