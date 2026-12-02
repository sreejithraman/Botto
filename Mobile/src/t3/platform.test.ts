import { Http, RpcClient, type HttpReply } from "@botto/core/t3";
import { expoPlatform } from "./platform";

const mockFetch = jest.fn<Promise<HttpReply>, [string, RequestInit]>();
jest.mock("expo/fetch", () => ({ fetch: (url: string, init: RequestInit) => mockFetch(url, init) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "08d57705-17d7-418a-b996-c1065c587457" }));

const origin = "https://mac.test";
const http = new Http(expoPlatform.fetchWithTimeout);
function reply(overrides: Partial<HttpReply> = {}): HttpReply {
  return {
    ok: true, status: 200, type: "default", headers: { get: () => null },
    text: async () => "", arrayBuffer: async () => new ArrayBuffer(0), ...overrides,
  };
}

afterEach(() => {
  mockFetch.mockReset();
  jest.restoreAllMocks();
});

test("workflow marker bytes match Desktop's UTF-8 and padded base64", () => {
  const marker = '{"name":"日本語 ☕️","id":"🌱"}';
  const bytes = expoPlatform.encodeUTF8(marker);
  const encoded = Buffer.from(marker, "utf8").toString("base64");
  expect(expoPlatform.encodeBase64(bytes)).toBe(encoded);
  expect(expoPlatform.decodeUTF8(expoPlatform.decodeBase64(encoded))).toBe(marker);
  for (const size of [0, 1, 2, 3, 256]) {
    const input = Uint8Array.from({ length: size }, (_, i) => i);
    const text = Buffer.from(input).toString("base64");
    expect(expoPlatform.encodeBase64(input)).toBe(text);
    expect(expoPlatform.decodeBase64(text)).toEqual(input);
  }
  expect(expoPlatform.decodeUTF8(Uint8Array.of(0xef, 0xbb, 0xbf, 0x61))).toBe("\uFEFFa");
  expect(expoPlatform.randomUUID()).toBe("08d57705-17d7-418a-b996-c1065c587457");
});

test("compares nested service data independently of field insertion order", () => {
  const model = { avatar: { color: "green", items: [null, "b"] }, optional: undefined };
  expect(expoPlatform.deepEqual(model, { optional: undefined, avatar: { items: [null, "b"], color: "green" } })).toBe(true);
  expect(expoPlatform.deepEqual(model, { avatar: model.avatar })).toBe(false);
  expect(expoPlatform.deepEqual(model.avatar, { color: "green", items: ["b", null] })).toBe(false);
  expect(expoPlatform.deepEqual([], {})).toBe(false);
});

test("the shared HTTP client refuses the first redirect and preserves the request headers", async () => {
  mockFetch.mockResolvedValue(reply({ redirected: false, ok: false, status: 307 }));
  await expect(http.socketTicket(origin, "fixture-token")).rejects.toMatchObject({ failure: { kind: "redirected" } });
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(mockFetch).toHaveBeenCalledWith(origin + "/api/auth/websocket-ticket/rpc", expect.objectContaining({
    headers: { Authorization: "Bearer fixture-token" }, redirect: "manual", credentials: "omit",
  }));
});

test("uses the HTTP deadline supplied by the caller", async () => {
  const timeout = jest.spyOn(AbortSignal, "timeout");
  mockFetch.mockResolvedValue(reply());
  await expoPlatform.fetchWithTimeout(origin, { method: "GET" }, 5_000);
  expect(timeout).toHaveBeenCalledWith(5_000);
});

test.each(["headers", "body"])("a timeout waiting for %s reaches the shared HTTP client", async (phase) => {
  const controller = new AbortController();
  jest.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  async function cancel(): Promise<never> {
    controller.abort(Object.assign(new Error("expired"), { name: "TimeoutError" }));
    throw new Error("Native request cancelled");
  }
  mockFetch.mockImplementation(async (_, init) => {
    expect(init.signal).toBe(controller.signal);
    return phase === "headers" ? cancel() : reply({ text: cancel });
  });
  await expect(http.environment(origin)).rejects.toMatchObject({ failure: { kind: "timeout" } });
});

// Expo cancels native I/O on the supplied signal, then rejects with a wrapped error.
function untilExpoAborts(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const stop = () => reject(new Error("Native request cancelled"));
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
}

test.each(["headers", "body"])("cancelling pairing stops Expo I/O while waiting for %s", async (phase) => {
  const caller = new AbortController();
  // Core only promises abort events and the aborted flag.
  const requestSignal = {
    get aborted() { return caller.signal.aborted; },
    addEventListener: caller.signal.addEventListener.bind(caller.signal),
    removeEventListener: caller.signal.removeEventListener.bind(caller.signal),
  };
  mockFetch.mockImplementation(async (_, { signal }) =>
    phase === "headers" ? untilExpoAborts(signal!) : reply({ text: () => untilExpoAborts(signal!) }));
  const fetching = expoPlatform.fetchWithTimeout(origin, { method: "GET" }, 100, requestSignal);
  const inFlight = phase === "headers" ? fetching : (await fetching).text();
  caller.abort();
  await expect(inFlight).rejects.toMatchObject({ name: "AbortError" });
});

test("the request deadline cancels Expo I/O and a later pairing abort keeps the timeout reason", async () => {
  const caller = new AbortController();
  mockFetch.mockImplementation((_, { signal }) => untilExpoAborts(signal!));
  const fetching = expoPlatform.fetchWithTimeout(origin, { method: "GET" }, 10, caller.signal);
  const nativeSignal = mockFetch.mock.calls[0][1].signal!;
  const stopped = jest.fn();
  nativeSignal.addEventListener("abort", stopped);
  await expect(fetching).rejects.toMatchObject({ name: "TimeoutError" });
  const timeoutReason = nativeSignal.reason;
  caller.abort();
  expect(nativeSignal.reason).toBe(timeoutReason);
  expect(stopped).toHaveBeenCalledTimes(1);
});

test("a previously cancelled attempt reaches Expo with its signal already aborted", async () => {
  const caller = new AbortController();
  caller.abort(new Error("pairing dismissed"));
  mockFetch.mockImplementation((_, { signal }) => untilExpoAborts(signal!));
  const fetching = expoPlatform.fetchWithTimeout(origin, { method: "POST" }, 100, caller.signal);
  expect(mockFetch.mock.calls[0][1].signal?.aborted).toBe(true);
  await expect(fetching).rejects.toBe(caller.signal.reason);
});

test("downloaded bytes reach the shared asset reader through streaming and buffered replies", async () => {
  const bytes = Uint8Array.of(0, 128, 255);
  const read = jest.fn().mockResolvedValueOnce({ done: false, value: bytes }).mockResolvedValue({ done: true });
  mockFetch.mockResolvedValueOnce(reply({ body: { getReader: () => ({ read, cancel: jest.fn() }) } }));
  mockFetch.mockResolvedValueOnce(reply({ body: null, arrayBuffer: async () => bytes.buffer }));
  await expect(http.asset(origin, "/api/assets/example")).resolves.toEqual(bytes);
  await expect(http.asset(origin, "/api/assets/example")).resolves.toEqual(bytes);
});

describe("the phone RPC socket", () => {
  const originalSocket = globalThis.WebSocket;
  const native = {
    binaryType: "", send: jest.fn(), close: jest.fn(), onopen: () => {}, onclose: () => {},
    onerror: () => {}, onmessage: (_: { data: unknown }) => {},
  };
  const construct = jest.fn(() => native);

  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(globalThis, "WebSocket", { configurable: true, writable: true, value: construct });
    jest.clearAllMocks();
  });
  afterEach(() => {
    globalThis.WebSocket = originalSocket;
    jest.useRealTimers();
  });

  test("opens the ticket URL and carries binary replies and text frames for core RPC", async () => {
    const opening = expoPlatform.openSocket(origin, "one + time");
    expect(construct).toHaveBeenCalledWith("wss://mac.test/ws?orchestrationProtocol=2&wsTicket=one%20%2B%20time");
    expect(native.binaryType).toBe("arraybuffer");
    native.onopen();
    const client = new RpcClient(await opening);
    for (const binary of [false, true]) {
      const pending = client.call("server.getConfig", {});
      const request = JSON.parse(native.send.mock.calls.at(-1)![0]);
      const frame = JSON.stringify({ _tag: "Exit", requestId: request.id, exit: { _tag: "Success", value: { cwd: "/旅" } } });
      native.onmessage({ data: binary ? new TextEncoder().encode(frame).buffer : frame });
      await expect(pending).resolves.toEqual({ cwd: "/旅" });
    }
    const pending = client.call("server.getConfig", {});
    native.onclose();
    await expect(pending).rejects.toMatchObject({ failure: { kind: "transport", sent: true } });
    expect(native.close).toHaveBeenCalled();
  });

  test.each(["error", "close", "timeout"])("a handshake %s rejects and releases its timer", async (cause) => {
    const opening = expoPlatform.openSocket(origin, "test");
    if (cause === "error") native.onerror();
    if (cause === "close") native.onclose();
    if (cause === "timeout") jest.advanceTimersByTime(30_000);
    const failure = cause === "timeout" ? { kind: "timeout" } : { kind: "transport", sent: false };
    await expect(opening).rejects.toMatchObject({ failure });
    expect(jest.getTimerCount()).toBe(0);
    if (cause === "timeout") expect(native.close).toHaveBeenCalled();
  });
});
