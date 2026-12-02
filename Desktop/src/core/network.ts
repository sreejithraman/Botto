import { checkedOrigin, orchestrationProtocol, type Platform, type Socket, WireError } from "@botto/core/t3";

export const fetchWithTimeout: Platform["fetchWithTimeout"] = (url, init, timeoutMs) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });

/** Opens T3's RPC socket at an origin with a one-time ticket. */
export function openSocket(origin: string, ticket: string): Promise<Socket> {
  const url = new URL("/ws", checkedOrigin(origin));
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = new URLSearchParams({ orchestrationProtocol, wsTicket: ticket }).toString();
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
