/**
 * Botto's one module of T3 wire glue: the RPC socket, the HTTP calls, and the
 * wire shapes, all typed against T3's own contracts (`vendor/t3-contracts`,
 * synced unmodified from the engine pin). Bumping the pin and syncing makes
 * typecheck point at every place T3's wire changed.
 *
 * The rest of `src/core` maps these shapes to Botto's model and never builds a
 * frame, URL or header itself.
 */
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import type * as RpcSchema from "effect/rpc/RpcSchema";

import type {
  OrchestrationV2DomainEvent,
  OrchestrationV2Run,
  OrchestrationV2RuntimeRequest,
  OrchestrationV2ThreadProjection,
  OrchestrationV2ThreadShell,
  OrchestrationV2TurnItem,
} from "../../vendor/t3-contracts/src/orchestrationV2.ts";
import type { WsRpcGroup } from "../../vendor/t3-contracts/src/rpc.ts";

// Wire shapes

type Rpcs = RpcGroup.Rpcs<typeof WsRpcGroup>;
/** Every RPC method T3 serves at the pin. */
export type Method = Rpc.Tag<Rpcs>;
type RpcOf<M extends Method> = Rpc.ExtractTag<Rpcs, M>;
/** A method's payload as JSON on the wire. */
export type Payload<M extends Method> =
  RpcOf<M> extends Rpc.Rpc<infer _T, infer P, infer _S, infer _E, infer _M, infer _R> ? P["Encoded"] : never;
/** A method's reply, or one item of its stream, as JSON on the wire. */
export type Reply<M extends Method> =
  RpcOf<M> extends Rpc.Rpc<infer _T, infer _P, infer S, infer _E, infer _M, infer _R>
    ? S extends RpcSchema.Stream<infer A, infer _F>
      ? A["Encoded"]
      : S["Encoded"]
    : never;

type Wire<S extends { readonly Encoded: unknown }> = S["Encoded"];
export type ThreadShell = Wire<typeof OrchestrationV2ThreadShell>;
export type ThreadProjection = Wire<typeof OrchestrationV2ThreadProjection>;
export type TurnItem = Wire<typeof OrchestrationV2TurnItem>;
export type Run = Wire<typeof OrchestrationV2Run>;
export type RuntimeRequest = Wire<typeof OrchestrationV2RuntimeRequest>;
export type DomainEvent = Wire<typeof OrchestrationV2DomainEvent>;
export type ShellItem = Reply<"orchestration.subscribeShell">;
/**
 * One item of a thread subscription. T3 wraps the union in a JSON codec, so the
 * members are spelled out here from the same schemas.
 */
export type ThreadItem =
  | { readonly kind: "synchronized" }
  | {
      readonly kind: "snapshot";
      readonly snapshotSequence: number;
      readonly projection: ThreadProjection;
      readonly hasMoreHistory?: boolean;
    }
  | { readonly kind: "event"; readonly sequence: number; readonly event: DomainEvent }
  | { readonly kind: "event"; readonly sequence: number; readonly event: { readonly type: string } };
export type Command = Payload<"orchestration.dispatchCommand">;
export type ServerConfig = Reply<"server.getConfig">;
export type Provider = ServerConfig["providers"][number];
export type ModelSelection = Extract<Command, { readonly type: "thread.create" }>["modelSelection"];
export type Project = Reply<"projects.mutate">;
export type AssetResource = Payload<"assets.createUrl">["resource"];

/** Protocol 2 is what Botto speaks; T3 refuses sockets that ask for another. */
export const orchestrationProtocol = "2";

// Errors

export type WireFailure =
  | { readonly kind: "closed" }
  | { readonly kind: "timeout" }
  | { readonly kind: "interrupted" }
  | { readonly kind: "invalidFrame" }
  /** The socket or an HTTP request failed in transit. `sent` is false only when nothing reached the host. */
  | { readonly kind: "transport"; readonly sent: boolean }
  /** T3 answered the request with a typed failure. */
  | { readonly kind: "remote"; readonly tag: string; readonly message: string }
  /** T3 died handling the request. */
  | { readonly kind: "defect"; readonly message: string }
  | { readonly kind: "http"; readonly status: number }
  /** T3 itself refused the credential (401 `auth_invalid`). */
  | { readonly kind: "credentialRefused" }
  /** A pairing code was sent, but whether T3 redeemed it is unknown. */
  | { readonly kind: "codeMayBeUsed" }
  | { readonly kind: "redirected" }
  | { readonly kind: "invalidResponse" }
  | { readonly kind: "tooLarge" };

export class WireError extends Error {
  constructor(readonly failure: WireFailure) {
    super(describe(failure));
    this.name = "WireError";
  }

  static is(error: unknown, kind?: WireFailure["kind"]): error is WireError {
    return error instanceof WireError && (kind === undefined || error.failure.kind === kind);
  }
}

function describe(failure: WireFailure): string {
  switch (failure.kind) {
    case "closed":
      return "The connection to Botto's engine closed.";
    case "timeout":
      return "Botto's engine took too long to respond.";
    case "interrupted":
      return "Botto's engine interrupted the request.";
    case "invalidFrame":
    case "invalidResponse":
      return "Botto's engine sent something Botto doesn't understand.";
    case "transport":
      return "Botto couldn't reach its engine.";
    case "remote":
    case "defect":
      return failure.message;
    case "http":
      return `Botto's engine answered with HTTP ${failure.status}.`;
    case "credentialRefused":
      return "Botto's engine refused its saved pairing.";
    case "codeMayBeUsed":
      return "The pairing code may already be used. Try pairing again.";
    case "redirected":
      return "Botto's engine redirected the request.";
    case "tooLarge":
      return "That file is too large to download.";
  }
}

// RPC

/** The socket the client speaks through; tests pass a fake. */
export interface Socket {
  send(text: string): void;
  close(): void;
  onMessage: ((text: string) => void) | null;
  onClose: (() => void) | null;
}

export interface Subscription<T> extends AsyncIterable<T> {
  /** Stops the stream and tells T3 to stop sending it. */
  close(): void;
}

interface Pending {
  readonly stream: boolean;
  readonly timer: ReturnType<typeof setTimeout> | undefined;
  push(value: unknown): boolean;
  finish(error?: WireError): void;
}

export interface RpcTiming {
  readonly heartbeatMs: number;
  readonly pongTimeoutMs: number;
  readonly requestTimeoutMs: number;
}

const defaultTiming: RpcTiming = { heartbeatMs: 15_000, pongTimeoutMs: 15_000, requestTimeoutMs: 30_000 };
const streamBuffer = 2048;

/**
 * Effect RPC over one WebSocket, as T3 serves it: requests, chunked streams
 * with acknowledgments, interrupts and a ping heartbeat. A failure ends every
 * outstanding request with the same error, and the client never reopens.
 */
export class RpcClient {
  private readonly pending = new Map<string, Pending>();
  private readonly timing: RpcTiming;
  private nextID = 0;
  private failure: WireError | undefined;
  private awaitingPong = false;
  private heartbeat: ReturnType<typeof setTimeout> | undefined;
  private readonly closeListeners = new Set<(error: WireError) => void>();

  constructor(
    private readonly socket: Socket,
    timing: Partial<RpcTiming> = {},
  ) {
    this.timing = { ...defaultTiming, ...timing };
    socket.onMessage = (text) => {
      try {
        this.receive(text);
      } catch (error) {
        this.terminate(error instanceof WireError ? error : new WireError({ kind: "invalidFrame" }));
      }
    };
    socket.onClose = () => this.terminate(new WireError({ kind: "transport", sent: true }));
    this.scheduleHeartbeat();
  }

  get isClosed(): boolean {
    return this.failure !== undefined;
  }

  /** Runs `listener` once when the client fails or closes. */
  onClose(listener: (error: WireError) => void): () => void {
    if (this.failure) {
      listener(this.failure);
      return () => {};
    }
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  /** Calls a method and resolves with its reply, or the first item when the method streams. */
  call<M extends Method>(method: M, payload: Payload<M>, options?: { readonly firstStreamValue?: boolean }): Promise<Reply<M>> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const id = this.request(method, payload, {
        stream: options?.firstStreamValue === true,
        timed: true,
        push: (value) => {
          if (settled) return true;
          settled = true;
          resolve(value as Reply<M>);
          if (options?.firstStreamValue) this.interrupt(id);
          return true;
        },
        finish: (error) => {
          if (settled) return;
          settled = true;
          reject(error ?? new WireError({ kind: "invalidFrame" }));
        },
      });
    });
  }

  /** Opens a stream. Items queue until read; a slow reader that falls 2048 behind ends the connection. */
  subscribe<M extends Method>(method: M, payload: Payload<M>): Subscription<Reply<M>> {
    const queue: unknown[] = [];
    let ended: { error?: WireError } | undefined;
    let wake: (() => void) | undefined;
    const id = this.request(method, payload, {
      stream: true,
      timed: false,
      push: (value) => {
        if (queue.length >= streamBuffer) return false;
        queue.push(value);
        wake?.();
        return true;
      },
      finish: (error) => {
        ended = error ? { error } : {};
        wake?.();
      },
    });
    const close = () => {
      if (ended) return;
      ended = { error: new WireError({ kind: "interrupted" }) };
      wake?.();
      this.interrupt(id);
    };
    return {
      close,
      [Symbol.asyncIterator]: () => ({
        next: async (): Promise<IteratorResult<Reply<M>>> => {
          while (queue.length === 0 && !ended) await new Promise<void>((resolve) => (wake = resolve));
          wake = undefined;
          if (queue.length > 0) return { done: false, value: queue.shift() as Reply<M> };
          if (ended?.error) throw ended.error;
          return { done: true, value: undefined };
        },
        return: async (): Promise<IteratorResult<Reply<M>>> => {
          close();
          return { done: true, value: undefined };
        },
      }),
    };
  }

  close(): void {
    this.terminate(new WireError({ kind: "closed" }));
  }

  private request(
    method: string,
    payload: unknown,
    handlers: { readonly stream: boolean; readonly timed: boolean; push(value: unknown): boolean; finish(error?: WireError): void },
  ): string {
    this.nextID += 1;
    const id = String(this.nextID);
    if (this.failure) {
      const failure = this.failure;
      queueMicrotask(() => handlers.finish(failure));
      return id;
    }
    const timer = handlers.timed
      ? setTimeout(() => this.interrupt(id, new WireError({ kind: "timeout" })), this.timing.requestTimeoutMs)
      : undefined;
    this.pending.set(id, { stream: handlers.stream, timer, push: handlers.push, finish: handlers.finish });
    this.send({ _tag: "Request", id, tag: method, payload, headers: [] });
    return id;
  }

  private send(frame: object): void {
    if (this.failure) return;
    try {
      this.socket.send(JSON.stringify(frame));
    } catch {
      this.terminate(new WireError({ kind: "transport", sent: false }));
    }
  }

  private receive(text: string): void {
    const frame = parseObject(text);
    const tag = frame?.["_tag"];
    if (!frame || typeof tag !== "string" || tag === "") throw new WireError({ kind: "invalidFrame" });
    switch (tag) {
      case "Ping":
        this.send({ _tag: "Pong" });
        return;
      case "Pong":
        this.awaitingPong = false;
        return;
      case "Defect":
        throw new WireError({ kind: "defect", message: defectMessage(frame["defect"]) });
      case "Chunk": {
        const id = frame["requestId"];
        const values = frame["values"];
        if (typeof id !== "string" || !Array.isArray(values)) throw new WireError({ kind: "invalidFrame" });
        const request = this.pending.get(id);
        if (!request) return;
        if (!request.stream) throw new WireError({ kind: "invalidFrame" });
        for (const value of values) {
          if (!request.push(value)) throw new WireError({ kind: "invalidFrame" });
        }
        this.send({ _tag: "Ack", requestId: id });
        return;
      }
      case "Exit": {
        const id = frame["requestId"];
        if (typeof id !== "string") throw new WireError({ kind: "invalidFrame" });
        const request = this.pending.get(id);
        if (!request) return;
        this.pending.delete(id);
        clearTimeout(request.timer);
        const exit = asObject(frame["exit"]);
        if (exit?.["_tag"] === "Success") {
          if (!request.stream) request.push(exit["value"]);
          request.finish();
        } else if (exit?.["_tag"] === "Failure") {
          request.finish(remoteError(exit["cause"]));
        } else {
          request.finish(new WireError({ kind: "invalidFrame" }));
        }
        return;
      }
      default:
        // Additive server notifications don't affect outstanding requests.
        return;
    }
  }

  private interrupt(id: string, error = new WireError({ kind: "interrupted" })): void {
    const request = this.pending.get(id);
    if (!request) return;
    this.pending.delete(id);
    clearTimeout(request.timer);
    request.finish(error);
    this.send({ _tag: "Interrupt", requestId: id });
  }

  private scheduleHeartbeat(): void {
    this.heartbeat = setTimeout(() => {
      if (this.failure) return;
      this.awaitingPong = true;
      this.send({ _tag: "Ping" });
      this.heartbeat = setTimeout(() => {
        if (this.awaitingPong) this.terminate(new WireError({ kind: "timeout" }));
        else this.scheduleHeartbeat();
      }, this.timing.pongTimeoutMs);
    }, this.timing.heartbeatMs);
  }

  private terminate(error: WireError): void {
    if (this.failure) return;
    this.failure = error;
    clearTimeout(this.heartbeat);
    const requests = [...this.pending.values()];
    this.pending.clear();
    for (const request of requests) {
      clearTimeout(request.timer);
      request.finish(error);
    }
    this.socket.onMessage = null;
    this.socket.onClose = null;
    try {
      this.socket.close();
    } catch {}
    for (const listener of this.closeListeners) listener(error);
    this.closeListeners.clear();
  }
}

function remoteError(cause: unknown): WireError {
  const object = asObject(cause);
  const reasons = Array.isArray(cause) ? cause : Array.isArray(object?.["reasons"]) ? (object["reasons"] as unknown[]) : [cause];
  for (const raw of reasons) {
    const reason = asObject(raw);
    if (reason?.["_tag"] === "Fail") {
      const error = asObject(reason["error"]);
      const tag = typeof error?.["_tag"] === "string" ? error["_tag"] : "Failure";
      const message =
        text(error?.["message"]) ?? text(error?.["reason"]) ?? text(reason["error"]) ?? "Botto's engine refused the request.";
      return new WireError({ kind: "remote", tag, message });
    }
    if (reason?.["_tag"] === "Die") return new WireError({ kind: "defect", message: defectMessage(reason["defect"]) });
  }
  return reasons.some((reason) => asObject(reason)?.["_tag"] === "Interrupt")
    ? new WireError({ kind: "interrupted" })
    : new WireError({ kind: "invalidFrame" });
}

function defectMessage(defect: unknown): string {
  return text(asObject(defect)?.["message"]) ?? text(defect) ?? "Botto's engine reported a failure.";
}

/** Opens T3's RPC socket at an origin with a one-time ticket. */
export function openSocket(origin: string, ticket: string): Promise<Socket> {
  const url = new URL("/ws", checkedOrigin(origin));
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = new URLSearchParams({ orchestrationProtocol, wsTicket: ticket }).toString();
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const adapter: Socket = {
      send: (text) => socket.send(text),
      close: () => socket.close(),
      onMessage: null,
      onClose: null,
    };
    const timeout = setTimeout(() => {
      socket.close();
      reject(new WireError({ kind: "timeout" }));
    }, defaultTiming.requestTimeoutMs);
    socket.onopen = () => {
      clearTimeout(timeout);
      resolve(adapter);
    };
    socket.onerror = () => {
      clearTimeout(timeout);
      reject(new WireError({ kind: "transport", sent: false }));
    };
    socket.onmessage = (event) => {
      if (typeof event.data === "string") adapter.onMessage?.(event.data);
      else adapter.onMessage?.(new TextDecoder().decode(event.data as ArrayBuffer));
    };
    socket.onclose = () => adapter.onClose?.();
  });
}

// HTTP

/** The HTTP client the wire uses; tests pass a fake. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface Environment {
  readonly environmentId: string;
  readonly label: string;
  readonly serverVersion: string;
}

const requestTimeoutMs = 30_000;

/** The largest host file Botto downloads. */
export const maximumDownloadBytes = 25 * 1024 * 1024;

export class Http {
  constructor(private readonly fetcher: Fetch = (url, init) => fetch(url, init)) {}

  async environment(origin: string): Promise<Environment> {
    const body = asObject(await this.json(origin, "/.well-known/t3/environment"));
    if (body?.["orchestrationProtocolVersion"] !== Number(orchestrationProtocol)) {
      throw new WireError({ kind: "remote", tag: "IncompatibleProtocol", message: "Botto's engine needs T3 orchestration protocol 2." });
    }
    const environmentId = text(body["environmentId"]);
    if (!environmentId) throw new WireError({ kind: "invalidResponse" });
    return { environmentId, label: text(body["label"]) ?? "", serverVersion: text(body["serverVersion"]) ?? "" };
  }

  /**
   * Exchanges a one-time pairing code for an access token. Once the code may
   * have reached T3 it is never sent again: anything but a token or T3's own
   * refusal ends with `codeMayBeUsed`.
   */
  async exchange(origin: string, code: string, clientLabel: string): Promise<string> {
    const form = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: code,
      subject_token_type: "urn:t3:params:oauth:token-type:environment-bootstrap",
      requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
      client_label: clientLabel,
      client_device_type: "desktop",
      client_os: "macos",
    } satisfies Record<string, string>);
    let response: Response;
    try {
      response = await this.send(origin, "/oauth/token", {
        method: "POST",
        body: form.toString(),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      });
    } catch (error) {
      if (error instanceof WireError && error.failure.kind === "transport" && !error.failure.sent) throw error;
      throw new WireError({ kind: "codeMayBeUsed" });
    }
    const body = await response.text().catch(() => "");
    if (!response.ok) {
      throw new WireError({ kind: isCredentialRefusal(response.status, body) ? "credentialRefused" : "codeMayBeUsed" });
    }
    const token = asObject(parseJSON(body));
    const accessToken = text(token?.["access_token"]);
    if (!accessToken || token?.["token_type"] !== "Bearer") throw new WireError({ kind: "codeMayBeUsed" });
    return accessToken;
  }

  async socketTicket(origin: string, token: string): Promise<string> {
    const body = asObject(await this.json(origin, "/api/auth/websocket-ticket/rpc", { method: "POST", token }));
    const ticket = text(body?.["ticket"]);
    if (!ticket) throw new WireError({ kind: "invalidResponse" });
    return ticket;
  }

  async projects(origin: string, token: string): Promise<readonly Project[]> {
    const body = asObject(await this.json(origin, "/api/projects", { token }));
    const projects = body?.["projects"];
    if (!Array.isArray(projects)) throw new WireError({ kind: "invalidResponse" });
    return projects as Project[];
  }

  async upload(origin: string, path: string, data: Uint8Array, mimeType: string): Promise<void> {
    if (!path.startsWith("/api/attachments/upload/")) throw new WireError({ kind: "invalidResponse" });
    const response = await this.send(origin, path, {
      method: "POST",
      body: new Uint8Array(data),
      headers: { "Content-Type": mimeType },
    });
    await this.check(response);
  }

  /** Reads a signed asset path, refusing anything past `maximumDownloadBytes`. */
  async asset(origin: string, path: string): Promise<Uint8Array> {
    if (!path.startsWith("/api/assets/")) throw new WireError({ kind: "invalidResponse" });
    const response = await this.check(await this.send(origin, path, { method: "GET" }));
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > maximumDownloadBytes) throw new WireError({ kind: "tooLarge" });
    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = response.body?.getReader();
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maximumDownloadBytes) {
          await reader.cancel();
          throw new WireError({ kind: "tooLarge" });
        }
        chunks.push(value);
      }
    }
    const data = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return data;
  }

  private async json(origin: string, path: string, options: { method?: string; token?: string } = {}): Promise<unknown> {
    const response = await this.check(
      await this.send(origin, path, {
        method: options.method ?? "GET",
        ...(options.token ? { headers: { Authorization: `Bearer ${options.token}` } } : {}),
      }),
    );
    const body = parseJSON(await response.text());
    if (body === undefined) throw new WireError({ kind: "invalidResponse" });
    return body;
  }

  private async check(response: Response): Promise<Response> {
    if (response.ok) return response;
    const body = await response.text().catch(() => "");
    if (isCredentialRefusal(response.status, body)) throw new WireError({ kind: "credentialRefused" });
    throw new WireError({ kind: "http", status: response.status });
  }

  private async send(origin: string, path: string, init: RequestInit): Promise<Response> {
    const url = endpoint(origin, path);
    let response: Response;
    try {
      response = await this.fetcher(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(requestTimeoutMs) });
    } catch (error) {
      throw new WireError({ kind: "transport", sent: !notSent(error) });
    }
    if ((response.status >= 300 && response.status < 400) || response.type === "opaqueredirect") {
      throw new WireError({ kind: "redirected" });
    }
    return response;
  }
}

/**
 * T3 itself refused the credential: 401 with `code: "auth_invalid"`, as
 * `EnvironmentAuthInvalidError` in the pinned contracts' environmentHttp.ts
 * answers. A relay's own 401 or 403 lacks that body.
 */
export function isCredentialRefusal(status: number, body: string): boolean {
  return status === 401 && asObject(parseJSON(body))?.["code"] === "auth_invalid";
}

/** Whether a failed fetch never reached the host: the connection itself was refused or unresolvable. */
function notSent(error: unknown): boolean {
  const cause = asObject(asObject(error)?.["cause"]);
  const code = text(cause?.["code"]);
  return code !== undefined && ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH"].includes(code);
}

/** An `http` or `https` origin with a host, no credentials and nothing after the port. */
export function checkedOrigin(address: string): string {
  const url = URL.parse(address);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) {
    throw new WireError({ kind: "invalidResponse" });
  }
  return url.origin;
}

function endpoint(origin: string, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) throw new WireError({ kind: "invalidResponse" });
  const base = checkedOrigin(origin);
  const url = new URL(path, base);
  if (url.origin !== base || url.hash) throw new WireError({ kind: "invalidResponse" });
  return url.toString();
}

/**
 * Reads the one-time code from a pairing URL as `t3 pair` prints it
 * (`http://host:port/pair#token=...`). Botto pairs with its own engine only,
 * so the URL's host is ignored and the code goes to `origin`.
 */
export function pairingCode(pairingURL: string): string | undefined {
  const url = URL.parse(pairingURL.trim());
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return undefined;
  const code = new URLSearchParams(url.hash.slice(1)).get("token")?.trim();
  return code || undefined;
}

// JSON helpers

export type JsonObject = Record<string, unknown>;

export function asObject(value: unknown): JsonObject | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : undefined;
}

export function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function parseJSON(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

function parseObject(source: string): JsonObject | undefined {
  return asObject(parseJSON(source));
}
