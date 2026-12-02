/**
 * Botto's one module of T3 wire glue: the RPC socket, the HTTP calls, and the
 * wire shapes, all typed against T3's own contracts (`vendor/t3-contracts`,
 * synced unmodified from the engine pin). Bumping the pin and syncing makes
 * typecheck point at every place T3's wire changed.
 *
 * The rest of `src/core` maps these shapes to Botto's model and never builds a
 * frame, URL or header itself.
 */
import { attachmentLimits, phonePairingLabel } from "../contract/model.ts";
import { runtime, parseAddress } from "../runtime.ts";
import type { HttpReply, HttpRequest, Platform, RequestSignal, Socket } from "../platform.ts";
import { asObject, parseJSON, parseObject, text } from "../json.ts";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import type * as RpcSchema from "effect/rpc/RpcSchema";

import type { OrchestrationV2ThreadStreamItem } from "../../vendor/t3-contracts/src/orchestrationV2.ts";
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

/**
 * One item of a Space's stream. T3 types its wire form `unknown`, for an opt-in
 * ID table Botto doesn't ask for, so this is the schema's own type: without the
 * table it matches the wire on every field Botto reads.
 */
export type ThreadStreamItem = OrchestrationV2ThreadStreamItem;

export type Command = Payload<"orchestration.dispatchCommand">;
export type ModelSelection = Extract<Command, { readonly type: "thread.create" }>["modelSelection"];
export type Project = Reply<"projects.mutate">;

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

export type { Socket } from "../platform.ts";

export interface Subscription<T> extends AsyncIterable<T> {
  /** Stops the stream and tells T3 to stop sending it. */
  close(): void;
}

interface Pending {
  readonly stream: boolean;
  readonly timer: ReturnType<typeof runtime.setTimeout> | undefined;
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
  private heartbeat: ReturnType<typeof runtime.setTimeout> | undefined;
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

  /** Runs `listener` once when the client fails or closes. */
  onClose(listener: (error: WireError) => void): () => void {
    if (this.failure) {
      listener(this.failure);
      return () => {};
    }
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  /** Calls a method and resolves with its reply. A cancelled caller interrupts only its request. */
  call<M extends Method>(method: M, payload: Payload<M>, signal?: RequestSignal): Promise<Reply<M>> {
    if (signal?.aborted) return Promise.reject(new WireError({ kind: "interrupted" }));
    return new Promise((resolve, reject) => {
      let settled = false;
      let id: string | undefined;
      const abort = () => { if (id !== undefined) this.interrupt(id); };
      function settle() {
        if (settled) return false;
        settled = true;
        signal?.removeEventListener("abort", abort);
        return true;
      }

      id = this.request(method, payload, {
        stream: false,
        timed: true,
        push: (value) => {
          if (settle()) resolve(value as Reply<M>);
          return true;
        },
        finish: (error) => {
          if (settle()) reject(error ?? new WireError({ kind: "invalidFrame" }));
        },
      });
      if (!settled && signal) {
        signal.addEventListener("abort", abort);
        if (signal.aborted) abort();
      }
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
      runtime.queueMicrotask(() => handlers.finish(failure));
      return id;
    }
    const timer = handlers.timed
      ? runtime.setTimeout(() => this.interrupt(id, new WireError({ kind: "timeout" })), this.timing.requestTimeoutMs)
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
        runtime.clearTimeout(request.timer);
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
    runtime.clearTimeout(request.timer);
    request.finish(error);
    this.send({ _tag: "Interrupt", requestId: id });
  }

  private scheduleHeartbeat(): void {
    this.heartbeat = runtime.setTimeout(() => {
      if (this.failure) return;
      this.awaitingPong = true;
      this.send({ _tag: "Ping" });
      this.heartbeat = runtime.setTimeout(() => {
        if (this.awaitingPong) this.terminate(new WireError({ kind: "timeout" }));
        else this.scheduleHeartbeat();
      }, this.timing.pongTimeoutMs);
    }, this.timing.heartbeatMs);
  }

  private terminate(error: WireError): void {
    if (this.failure) return;
    this.failure = error;
    runtime.clearTimeout(this.heartbeat);
    const requests = [...this.pending.values()];
    this.pending.clear();
    for (const request of requests) {
      runtime.clearTimeout(request.timer);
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

// HTTP


export interface Environment {
  readonly environmentId: string;
  readonly label: string;
  readonly serverVersion: string;
}

const requestTimeoutMs = 30_000;

/** The largest host file Botto downloads. */
export const maximumDownloadBytes = attachmentLimits.fileBytes;

export interface ClientIdentity {
  readonly label: string;
  readonly deviceType: "desktop" | "mobile";
  readonly os: "macos" | "ios";
}

export const phoneClient: ClientIdentity = { label: phonePairingLabel, deviceType: "mobile", os: "ios" };

interface HttpOptions {
  readonly timeoutMs?: number;
  readonly signal?: RequestSignal | undefined;
}

export class Http {
  constructor(private readonly fetcher: Platform["fetchWithTimeout"]) {}

  async environment(origin: string, options: HttpOptions & { requireDescriptor?: boolean } = {}): Promise<Environment> {
    const body = asObject(await this.json(origin, "/.well-known/t3/environment", options));
    if (options.requireDescriptor && !body) throw new WireError({ kind: "invalidResponse" });
    if (body?.["orchestrationProtocolVersion"] !== Number(orchestrationProtocol)) {
      throw new WireError({ kind: "remote", tag: "IncompatibleProtocol", message: "Botto's engine needs T3 orchestration protocol 2." });
    }
    const environmentId = text(body["environmentId"]);
    const label = text(body["label"]);
    const serverVersion = text(body["serverVersion"]);
    if (!environmentId || (options.requireDescriptor && (label === undefined || serverVersion === undefined))) {
      throw new WireError({ kind: "invalidResponse" });
    }
    return { environmentId, label: label ?? "", serverVersion: serverVersion ?? "" };
  }

  /**
   * Exchanges a one-time pairing code for an access token. Once the code may
   * have reached T3 it is never sent again: anything but a token or T3's own
   * refusal ends with `codeMayBeUsed`.
   */
  async exchange(origin: string, code: string, client: ClientIdentity | string, signal?: RequestSignal): Promise<string> {
    const identity = typeof client === "string" ? { label: client, deviceType: "desktop", os: "macos" } : client;
    const form = new runtime.URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: code,
      subject_token_type: "urn:t3:params:oauth:token-type:environment-bootstrap",
      requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
      client_label: identity.label,
      client_device_type: identity.deviceType,
      client_os: identity.os,
    } satisfies Record<string, string>);
    let response: HttpReply;
    try {
      response = await this.send(origin, "/oauth/token", {
        method: "POST",
        body: form.toString(),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      }, { signal });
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

  async upload(origin: string, path: unknown, data: Uint8Array, mimeType: string): Promise<void> {
    if (typeof path !== "string" || !path.startsWith("/api/attachments/upload/")) throw new WireError({ kind: "invalidResponse" });
    const response = await this.send(origin, path, {
      method: "POST",
      body: new Uint8Array(data),
      headers: { "Content-Type": mimeType },
    });
    await this.check(response);
  }

  /** Reads a signed asset path, stopping the request at `maximumDownloadBytes`. */
  async asset(origin: string, path: unknown, { signal }: Pick<HttpOptions, "signal"> = {}): Promise<Uint8Array> {
    const prefix = "/api/assets/";
    if (typeof path !== "string" || !path.startsWith(prefix)) throw new WireError({ kind: "invalidResponse" });
    if (signal?.aborted) throw new WireError({ kind: "interrupted" });

    // Cancelling an Expo stream drops its data, but only aborting fetch stops the request.
    const controller = new runtime.AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort);
    try {
      const response = await this.send(origin, path, { method: "GET" }, { signal: controller.signal }, prefix);
      if (!response.ok) throw new WireError({ kind: "http", status: response.status });
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > maximumDownloadBytes) {
        void response.body?.cancel?.().catch(() => {});
        throw new WireError({ kind: "tooLarge" });
      }

      const reader = response.body?.getReader?.();
      if (!reader) {
        const bytes = new Uint8Array(await body(() => response.arrayBuffer()));
        if (signal?.aborted) throw new WireError({ kind: "interrupted" });
        if (bytes.byteLength > maximumDownloadBytes) throw new WireError({ kind: "tooLarge" });
        return bytes;
      }
      let data = new Uint8Array();
      let length = 0;
      for (;;) {
        const chunk = await body(() => reader.read());
        if (signal?.aborted) throw new WireError({ kind: "interrupted" });
        if (chunk.done) break;
        const { value } = chunk;
        const end = length + value.byteLength;
        if (end > maximumDownloadBytes) {
          void reader.cancel().catch(() => {});
          throw new WireError({ kind: "tooLarge" });
        }
        if (end > data.byteLength) {
          const expanded = new Uint8Array(Math.min(maximumDownloadBytes, Math.max(16_384, data.byteLength * 2, end)));
          expanded.set(data.subarray(0, length));
          data = expanded;
        }
        data.set(value, length);
        length = end;
      }
      return data.byteLength === length ? data : data.slice(0, length);
    } catch (error) {
      controller.abort();
      if (signal?.aborted) throw new WireError({ kind: "interrupted" });
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  }

  private async json(
    origin: string,
    path: string,
    options: HttpOptions & { method?: string; token?: string } = {},
  ): Promise<unknown> {
    const response = await this.check(
      await this.send(origin, path, {
        method: options.method ?? "GET",
        ...(options.token ? { headers: { Authorization: `Bearer ${options.token}` } } : {}),
      }, options),
      options.token !== undefined,
    );
    const parsed = parseJSON(await body(() => response.text()));
    if (parsed === undefined) throw new WireError({ kind: "invalidResponse" });
    return parsed;
  }

  private async check(response: HttpReply, sentCredential = false): Promise<HttpReply> {
    if (response.ok) return response;
    const body = await response.text().catch(() => "");
    if (sentCredential && isCredentialRefusal(response.status, body)) throw new WireError({ kind: "credentialRefused" });
    throw new WireError({ kind: "http", status: response.status });
  }

  private async send(
    origin: string, path: string, init: HttpRequest, options: HttpOptions = {}, pathPrefix?: string,
  ): Promise<HttpReply> {
    const url = endpoint(origin, path, pathPrefix);
    const { timeoutMs = requestTimeoutMs, signal } = options;
    const request = { ...init, redirect: "manual" } as const;
    let response: HttpReply;
    try {
      response = await (signal ? this.fetcher(url, request, timeoutMs, signal) : this.fetcher(url, request, timeoutMs));
    } catch (error) {
      if (asObject(error)?.["name"] === "TimeoutError") throw new WireError({ kind: "timeout" });
      throw new WireError({ kind: "transport", sent: !notSent(error) });
    }
    if (response.redirected || (response.status >= 300 && response.status < 400) || response.type === "opaqueredirect") {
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
  const url = parseAddress(address);
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) {
    throw new WireError({ kind: "invalidResponse" });
  }
  return url.origin;
}

export function socketURL(origin: string, ticket: string): string {
  const base = checkedOrigin(origin).replace(/^http/u, "ws");
  return `${base}/ws?orchestrationProtocol=${orchestrationProtocol}&wsTicket=${encodeURIComponent(ticket)}`;
}

function endpoint(origin: string, path: string, pathPrefix?: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) throw new WireError({ kind: "invalidResponse" });
  const base = checkedOrigin(origin);
  const url = new runtime.URL(path, base);
  if (url.origin !== base || url.hash || (pathPrefix && !url.pathname.startsWith(pathPrefix))) {
    throw new WireError({ kind: "invalidResponse" });
  }
  return url.toString();
}

/**
 * Reads the one-time code from a pairing URL as `t3 pair` prints it
 * (`http://host:port/pair#token=...`). Botto pairs with its own engine only,
 * so the URL's host is ignored and the code goes to `origin`.
 */
export function pairingCode(pairingURL: string): string | undefined {
  const url = parseAddress(pairingURL.trim());
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return undefined;
  const code = new runtime.URLSearchParams(url.hash.slice(1)).get("token")?.trim();
  return code || undefined;
}

// JSON helpers

export { asObject, list, objects, text, type JsonObject } from "../json.ts";
/** Reads a response body, reporting a connection lost or timed out partway as the transport failure it is. */
async function body<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (asObject(error)?.["name"] === "TimeoutError") throw new WireError({ kind: "timeout" });
    throw new WireError({ kind: "transport", sent: true });
  }
}
