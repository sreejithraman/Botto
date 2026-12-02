import { describe, expect, test, vi } from "vitest";
import { openSocket } from "./network.ts";

describe("the WebSocket", () => {
  test("binary frames arrive as text", async () => {
    const sockets: FakeWebSocket[] = [];
    class FakeWebSocket {
      binaryType = "blob";
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onmessage: ((event: { data: unknown }) => void) | null = null;
      constructor(readonly url: string) {
        sockets.push(this);
        queueMicrotask(() => this.onopen?.());
      }
      send() {}
      close() {}
    }
    vi.stubGlobal("WebSocket", FakeWebSocket);
    try {
      const socket = await openSocket("http://127.0.0.1:4000", "ticket");
      const received: string[] = [];
      socket.onMessage = (text) => received.push(text);
      expect(sockets[0]?.url).toBe("ws://127.0.0.1:4000/ws?orchestrationProtocol=2&wsTicket=ticket");
      expect(sockets[0]?.binaryType).toBe("arraybuffer");
      sockets[0]?.onmessage?.({ data: new TextEncoder().encode('{"_tag":"Pong"}').buffer });
      expect(received).toEqual(['{"_tag":"Pong"}']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
