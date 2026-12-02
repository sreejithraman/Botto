import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { socketURL, type Platform, type Socket, WireError } from "@botto/core/t3";

export const fetchWithTimeout: Platform["fetchWithTimeout"] = (url, init, timeoutMs) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });

/** Opens T3's RPC socket at an origin with a one-time ticket. */
export function openSocket(origin: string, ticket: string): Promise<Socket> {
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
      socket.close();
      reject(new WireError({ kind: "timeout" }));
    }, 30_000);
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
      else if (event.data instanceof ArrayBuffer) adapter.onMessage?.(new TextDecoder().decode(event.data));
      // Anything else isn't a frame; the client's frame check rejects it.
      else adapter.onMessage?.("");
    };
    socket.onclose = () => adapter.onClose?.();
  });
}

export const nodePlatform: Platform = {
  randomUUID,
  encodeBase64: (bytes) => Buffer.from(bytes).toString("base64"),
  decodeBase64: (text) => Buffer.from(text, "base64"),
  encodeUTF8: (text) => Buffer.from(text, "utf8"),
  decodeUTF8: (bytes) => Buffer.from(bytes).toString("utf8"),
  deepEqual: isDeepStrictEqual,
  fetchWithTimeout,
  openSocket,
};
