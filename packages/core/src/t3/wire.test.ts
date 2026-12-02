// Ports BottoCore's T3RPCClientTests and pairing exchange rules.
import { describe, expect, test } from "vitest";

import { Http, isCredentialRefusal, pairingCode, RpcClient, type Socket, WireError } from "./wire.ts";

class TestSocket implements Socket {
  readonly sent: Record<string, unknown>[] = [];
  closed = false;
  onMessage: ((text: string) => void) | null = null;
  onClose: (() => void) | null = null;
  send(text: string) {
    if (this.closed) throw new Error("closed");
    this.sent.push(JSON.parse(text) as Record<string, unknown>);
  }
  close() {
    this.closed = true;
  }
  push(frame: object) {
    this.onMessage?.(JSON.stringify(frame));
  }
  last() {
    return this.sent.at(-1) ?? {};
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe("the RPC client", () => {
  test("requests return values and typed failures", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket);
    const result = client.call("server.getConfig", {});
    const request = socket.last();
    expect(request).toMatchObject({ _tag: "Request", tag: "server.getConfig", headers: [] });
    socket.push({ _tag: "Exit", requestId: request["id"], exit: { _tag: "Success", value: { cwd: "/home/host" } } });
    expect(await result).toEqual({ cwd: "/home/host" });

    const rejected = client.call("projects.readFile", {} as never);
    socket.push({
      _tag: "Exit",
      requestId: socket.last()["id"],
      exit: { _tag: "Failure", cause: [{ _tag: "Fail", error: { _tag: "ProjectReadFileError", message: "Missing" } }] },
    });
    await expect(rejected).rejects.toMatchObject({ failure: { kind: "remote", tag: "ProjectReadFileError", message: "Missing" } });
    const died = client.call("server.getConfig", {});
    socket.push({ _tag: "Exit", requestId: socket.last()["id"], exit: { _tag: "Failure", cause: [{ _tag: "Die", defect: "Expected object" }] } });
    await expect(died).rejects.toMatchObject({ failure: { kind: "defect", message: "Expected object" } });
    client.close();
  });

  test("chunks are acknowledged once per frame and closing a stream interrupts it", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket);
    const stream = client.subscribe("orchestration.subscribeShell", {});
    const id = socket.last()["id"];
    socket.push({ _tag: "Chunk", requestId: id, values: ["a", "b"] });
    expect(socket.last()).toEqual({ _tag: "Ack", requestId: id });
    const iterator = stream[Symbol.asyncIterator]();
    expect(await iterator.next()).toEqual({ done: false, value: "a" });
    expect(await iterator.next()).toEqual({ done: false, value: "b" });
    stream.close();
    expect(socket.last()).toEqual({ _tag: "Interrupt", requestId: id });
    await expect(iterator.next()).rejects.toMatchObject({ failure: { kind: "interrupted" } });
    client.close();
  });

  test("additive frames and fields keep the connection usable", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket);
    const closed = closes(client);
    const result = client.call("server.getConfig", {});
    socket.push({ _tag: "ServerNotice", message: "A new optional notification" });
    socket.push({ _tag: "Exit", requestId: socket.last()["id"], extra: true, exit: { _tag: "Success", value: 1 } });
    expect(await result).toBe(1);
    expect(closed()).toBe(false);
    client.close();
  });

  test("pings are answered, and a defect fails every outstanding request", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket);
    const waiting = client.call("server.getConfig", {});
    socket.push({ _tag: "Ping" });
    expect(socket.last()).toEqual({ _tag: "Pong" });
    socket.push({ _tag: "Defect", defect: { message: "broken" } });
    await expect(waiting).rejects.toMatchObject({ failure: { kind: "defect", message: "broken" } });
    expect(socket.closed).toBe(true);
    await expect(client.call("server.getConfig", {})).rejects.toMatchObject({ failure: { kind: "defect" } });
  });

  test("a missing pong closes the socket and fails what is waiting", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket, { heartbeatMs: 10, pongTimeoutMs: 15 });
    const waiting = client.call("server.getConfig", {});
    await expect(waiting).rejects.toMatchObject({ failure: { kind: "timeout" } });
    expect(socket.sent.map((frame) => frame["_tag"])).toEqual(["Request", "Ping"]);
    expect(socket.closed).toBe(true);
  });

  test("a heartbeat answered in time keeps going", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket, { heartbeatMs: 10, pongTimeoutMs: 20 });
    const closed = closes(client);
    for (let round = 0; round < 3; round += 1) {
      while (socket.last()["_tag"] !== "Ping") await wait(2);
      socket.sent.length = 0;
      socket.push({ _tag: "Pong" });
    }
    expect(closed()).toBe(false);
    client.close();
  });

  test("calls time out and interrupt", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket, { requestTimeoutMs: 20 });
    const closed = closes(client);
    await expect(client.call("server.getConfig", {})).rejects.toMatchObject({ failure: { kind: "timeout" } });
    expect(socket.last()["_tag"]).toBe("Interrupt");
    expect(closed()).toBe(false);
    client.close();
  });

  test("a socket that closes ends requests as a transport failure that may have been sent", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket);
    const waiting = client.call("orchestration.dispatchCommand", {} as never);
    socket.onClose?.();
    await expect(waiting).rejects.toMatchObject({ failure: { kind: "transport", sent: true } });
  });

  test("a garbled frame closes the connection", async () => {
    const socket = new TestSocket();
    const client = new RpcClient(socket);
    const waiting = client.call("server.getConfig", {});
    socket.onMessage?.("not json");
    await expect(waiting).rejects.toMatchObject({ failure: { kind: "invalidFrame" } });
  });
});

describe("pairing", () => {
  test("reads the one-time code from the URL `t3 pair` prints", () => {
    expect(pairingCode("http://192.168.1.20:3774/pair#token=abc123")).toBe("abc123");
    expect(pairingCode("  http://127.0.0.1:3774/pair#token=a%2Bb  ")).toBe("a+b");
    expect(pairingCode("http://127.0.0.1:3774/pair")).toBeUndefined();
    expect(pairingCode("t3code://pair?token=abc")).toBeUndefined();
  });

  test("only T3's own 401 auth_invalid body refuses a credential", () => {
    expect(isCredentialRefusal(401, '{"code":"auth_invalid"}')).toBe(true);
    expect(isCredentialRefusal(401, "Unauthorized")).toBe(false);
    expect(isCredentialRefusal(403, '{"code":"auth_invalid"}')).toBe(false);
  });

  const origin = "http://127.0.0.1:4000";
  const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

  test("an exchange returns the bearer token", async () => {
    const seen: { url: string; body: string }[] = [];
    const http = new Http(async (url, init) => {
      seen.push({ url, body: String(init.body) });
      return new Response(JSON.stringify({ access_token: "token", token_type: "Bearer" }), { status: 200 });
    });
    expect(await http.exchange(origin, "code", "Botto Desktop")).toBe("token");
    expect(seen[0]?.url).toBe(`${origin}/oauth/token`);
    expect(new URLSearchParams(seen[0]?.body).get("subject_token")).toBe("code");
    expect(new URLSearchParams(seen[0]?.body).get("client_device_type")).toBe("desktop");
  });

  test("once a code may have reached T3, only its own refusal says so", async () => {
    await expect(new Http(reply(401, { code: "auth_invalid" })).exchange(origin, "c", "l")).rejects.toMatchObject({
      failure: { kind: "credentialRefused" },
    });
    await expect(new Http(reply(500, {})).exchange(origin, "c", "l")).rejects.toMatchObject({ failure: { kind: "codeMayBeUsed" } });
    await expect(new Http(reply(200, { token_type: "Bearer" })).exchange(origin, "c", "l")).rejects.toMatchObject({
      failure: { kind: "codeMayBeUsed" },
    });
    const lost = new Http(async () => {
      throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
    });
    await expect(lost.exchange(origin, "c", "l")).rejects.toMatchObject({ failure: { kind: "codeMayBeUsed" } });
    const refused = new Http(async () => {
      throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
    });
    await expect(refused.exchange(origin, "c", "l")).rejects.toMatchObject({ failure: { kind: "transport", sent: false } });
  });

  test("redirects and foreign asset paths are refused", async () => {
    const redirect = new Http(async () => new Response(null, { status: 302, headers: { Location: "http://elsewhere" } }));
    await expect(redirect.environment(origin)).rejects.toMatchObject({ failure: { kind: "redirected" } });
    for (const metadata of [{ redirected: true }, { type: "opaqueredirect" }]) {
      const followed = new Http(async () => Object.defineProperties(Response.json({}), Object.getOwnPropertyDescriptors(metadata)));
      await expect(followed.environment(origin)).rejects.toMatchObject({ failure: { kind: "redirected" } });
    }
    const http = new Http(reply(200, {}));
    await expect(http.asset(origin, "/api/projects")).rejects.toBeInstanceOf(WireError);
    await expect(http.upload(origin, "//evil/api/attachments/upload/x", new Uint8Array(1), "text/plain")).rejects.toBeInstanceOf(
      WireError,
    );
  });

  test("an asset over 25 MiB is refused while it downloads", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    const http = new Http(async () => {
      let sent = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          sent += 1;
          if (sent > 30) controller.close();
          else controller.enqueue(chunk);
        },
      });
      return new Response(body, { status: 200 });
    });
    await expect(http.asset(origin, "/api/assets/signed")).rejects.toMatchObject({ failure: { kind: "tooLarge" } });
  });

  test("a signed path that isn't a string is refused before any request", async () => {
    let requests = 0;
    const http = new Http(async () => {
      requests += 1;
      return new Response(null, { status: 200 });
    });
    await expect(http.asset(origin, 42)).rejects.toMatchObject({ failure: { kind: "invalidResponse" } });
    await expect(http.upload(origin, undefined, new Uint8Array(1), "text/plain")).rejects.toMatchObject({ failure: { kind: "invalidResponse" } });
    expect(requests).toBe(0);
  });

  test("an asset declared over 25 MiB is refused without reading its body", async () => {
    let cancelled = false;
    const http = new Http(async () => {
      const body = new ReadableStream<Uint8Array>({
        cancel() {
          cancelled = true;
        },
      });
      return new Response(body, { status: 200, headers: { "content-length": String(26 * 1024 * 1024) } });
    });
    await expect(http.asset(origin, "/api/assets/signed")).rejects.toMatchObject({ failure: { kind: "tooLarge" } });
    expect(cancelled).toBe(true);
  });

  test("a body that fails while it downloads is a transport failure", async () => {
    const http = new Http(async () => {
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.error(new TypeError("terminated"));
        },
      });
      return new Response(body, { status: 200 });
    });
    await expect(http.asset(origin, "/api/assets/signed")).rejects.toMatchObject({ failure: { kind: "transport", sent: true } });
  });

  test("the environment must speak orchestration protocol 2", async () => {
    await expect(new Http(reply(200, { environmentId: "e", orchestrationProtocolVersion: 1 })).environment(origin)).rejects.toMatchObject({
      failure: { kind: "remote", tag: "IncompatibleProtocol" },
    });
    expect(await new Http(reply(200, { environmentId: "e", label: "Mac", serverVersion: "0.1.12", orchestrationProtocolVersion: 2 })).environment(origin)).toEqual({
      environmentId: "e",
      label: "Mac",
      serverVersion: "0.1.12",
    });
  });
});

/** Whether the client has closed, as its `onClose` listeners hear it. */
function closes(client: RpcClient): () => boolean {
  let closed = false;
  client.onClose(() => {
    closed = true;
  });
  return () => closed;
}

test("an asset without a streaming body returns its bytes and still enforces the limit", async () => {
  let bytes = new Uint8Array([0, 128, 255]);
  const http = new Http(async () => ({
    ok: true, status: 200, type: "basic", headers: new Headers(), body: null,
    text: async () => "", arrayBuffer: async () => bytes.buffer,
  }));
  expect(await http.asset("https://mac.test", "/api/assets/file")).toEqual(bytes);
  bytes = new Uint8Array(25 * 1024 * 1024 + 1);
  await expect(http.asset("https://mac.test", "/api/assets/file")).rejects.toMatchObject({ failure: { kind: "tooLarge" } });
});

test("timeout errors from the host need only their name", async () => {
  const http = new Http(async () => { throw { name: "TimeoutError" }; });
  await expect(http.environment("https://mac.test")).rejects.toMatchObject({ failure: { kind: "timeout" } });
});

test("a declared oversized response needs no stream to refuse it", async () => {
  const http = new Http(async () => ({
    ok: true, status: 200, type: "basic", headers: new Headers({ "content-length": String(26 * 1024 * 1024) }),
    body: {}, text: async () => "", arrayBuffer: async () => { throw new Error("unexpected read"); },
  }));
  await expect(http.asset("https://mac.test", "/api/assets/file")).rejects.toMatchObject({ failure: { kind: "tooLarge" } });
});

test("an asset request stays on the signed asset route after URL normalization", async () => {
  let calls = 0;
  const http = new Http(async () => { calls++; return new Response(); });
  await expect(http.asset("https://mac.test", "/api/assets/../projects"))
    .rejects.toMatchObject({ failure: { kind: "invalidResponse" } });
  await expect(http.asset("https://mac.test", "/api/assets/%2e%2e/projects"))
    .rejects.toMatchObject({ failure: { kind: "invalidResponse" } });
  expect(calls).toBe(0);
});

test("asset error bodies are never buffered", async () => {
  let bodyReads = 0;
  const http = new Http(async () => ({
    status: 404, ok: false, type: "basic", headers: new Headers(),
    text: async () => { bodyReads++; throw new Error("The error body was read"); },
    arrayBuffer: async () => { bodyReads++; throw new Error("The error body was read"); },
  }));
  await expect(http.asset("https://mac.test", "/api/assets/signed"))
    .rejects.toMatchObject({ failure: { kind: "http", status: 404 } });
  expect(bodyReads).toBe(0);
});

test("aborting an asset mid-read cancels the underlying request and withholds bytes", async () => {
  let reading!: () => void;
  const started = new Promise<void>((resolve) => { reading = resolve; });
  let stopped = false;
  const http = new Http(async (_url, _request, _timeout, signal) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(Uint8Array.of(65));
      signal?.addEventListener("abort", () => {
        stopped = true;
        controller.error(new Error("aborted"));
      });
    },
    pull() { reading(); },
  }, { highWaterMark: 0 })));
  const controller = new AbortController();
  const download = http.asset("https://mac.test", "/api/assets/signed", { signal: controller.signal });
  const rejected = expect(download).rejects.toMatchObject({ failure: { kind: "interrupted" } });
  await started;
  controller.abort();
  await rejected;
  expect(stopped).toBe(true);
});

test("an over-budget stream stops the request even if the stream's own cancel doesn't stop the transport", async () => {
  let stopped = false;
  const http = new Http(async (_url, _request, _timeout, signal) => {
    signal?.addEventListener("abort", () => { stopped = true; });
    return new Response(new Uint8Array(26 * 1024 * 1024));
  });
  await expect(http.asset("https://mac.test", "/api/assets/signed"))
    .rejects.toMatchObject({ failure: { kind: "tooLarge" } });
  expect(stopped).toBe(true);
});

test("a cancelled RPC interrupts only that request and ignores its late reply", async () => {
  const socket = new TestSocket();
  const client = new RpcClient(socket);
  const controller = new AbortController();
  try {
    const cancelled = client.call("server.getConfig", {}, controller.signal);
    const id = socket.last()["id"];
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ failure: { kind: "interrupted" } });
    expect(socket.last()).toEqual({ _tag: "Interrupt", requestId: id });
    socket.push({ _tag: "Exit", requestId: id, exit: { _tag: "Success", value: { cwd: "/retired" } } });

    const next = client.call("server.getConfig", {});
    socket.push({ _tag: "Exit", requestId: socket.last()["id"], exit: { _tag: "Success", value: { cwd: "/current" } } });
    expect(await next).toEqual({ cwd: "/current" });
  } finally {
    client.close();
  }
});
