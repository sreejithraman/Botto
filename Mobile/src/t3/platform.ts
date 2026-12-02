import { socketURL, WireError, type Platform, type Socket } from "@botto/core/t3";
import { fetch as expoFetch } from "expo/fetch";
import { randomUUID } from "expo-crypto";
import { decodeBase64, encodeBase64 } from "./base64";

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Service snapshots contain records, arrays and primitives, including optional fields.
function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, i) => deepEqual(value, right[i]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && deepEqual(left[key], right[key]));
}

function fetchSignal(timeoutMs: number, caller: Parameters<Platform["fetchWithTimeout"]>[3]): AbortSignal {
  const deadline = AbortSignal.timeout(timeoutMs);
  if (!caller) return deadline;

  // React Native's AbortSignal.any requires native signals. Core accepts an event source.
  const cancellation = new AbortController();
  const cancel = () => cancellation.abort("reason" in caller ? caller.reason : undefined);
  const signal = AbortSignal.any([cancellation.signal, deadline]);
  if (caller.aborted) {
    cancel();
  } else {
    caller.addEventListener("abort", cancel);
    signal.addEventListener("abort", () => caller.removeEventListener("abort", cancel), { once: true });
  }
  return signal;
}

const fetchWithTimeout: Platform["fetchWithTimeout"] = async (url, init, timeoutMs, caller) => {
  const signal = fetchSignal(timeoutMs, caller);
  // Expo wraps native cancellation errors during request start and buffered body reads.
  const onError = (error: unknown): never => {
    throw signal.aborted ? signal.reason : error;
  };
  const response = await expoFetch(url, { ...init, credentials: "omit", redirect: "manual", signal }).catch(onError);
  return {
    status: response.status,
    ok: response.ok,
    type: response.type,
    redirected: response.redirected,
    headers: response.headers,
    get body() { return response.body; },
    arrayBuffer: () => response.arrayBuffer().catch(onError),
    text: () => response.text().catch(onError),
  };
};

const openSocket: Platform["openSocket"] = (origin, ticket) => {
  const url = socketURL(origin, ticket);
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    const adapter: Socket = {
      send: (text) => socket.send(text),
      close: () => socket.close(),
      onMessage: null,
      onClose: null,
    };
    const timeout = setTimeout(() => {
      reject(new WireError({ kind: "timeout" }));
      socket.close();
    }, 30_000);
    const handshakeFailed = () => {
      clearTimeout(timeout);
      reject(new WireError({ kind: "transport", sent: false }));
    };
    socket.onerror = handshakeFailed;
    socket.onclose = handshakeFailed;
    socket.onopen = () => {
      clearTimeout(timeout);
      socket.onerror = null;
      socket.onclose = () => adapter.onClose?.();
      resolve(adapter);
    };
    socket.onmessage = ({ data }) => {
      if (typeof data === "string") adapter.onMessage?.(data);
      else if (data instanceof ArrayBuffer) adapter.onMessage?.(new TextDecoder().decode(data));
      else adapter.onMessage?.("");
    };
  });
};

export const expoPlatform: Platform = {
  randomUUID,
  encodeBase64,
  decodeBase64,
  encodeUTF8: (text) => new TextEncoder().encode(text),
  decodeUTF8: (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes),
  deepEqual,
  fetchWithTimeout,
  openSocket,
};
