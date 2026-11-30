import { createServer, type Socket } from "node:net";

import type { T3PushBridge } from "./bridge.ts";
import { decodeRegistration, isHex, open, seal } from "./protocol.ts";

const frameLimit = 4_096;

export interface RegistrationListener {
  readonly port: number;
  close(): Promise<void>;
}

/** The phone sends one authenticated, length-prefixed request over local TCP. */
export function listenForRegistration(bridge: T3PushBridge, port: number, host?: string): Promise<RegistrationListener> {
  const sockets = new Set<Socket>();
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    socket.on("error", () => socket.destroy());
    if (sockets.size >= 16) {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    const timeout = setTimeout(() => socket.destroy(), 15_000);
    socket.once("close", () => clearTimeout(timeout));
    const abandon = () => socket.destroy();
    socket.once("end", abandon);

    let length: number | undefined;
    const receive = () => {
      if (length === undefined) {
        const header: Buffer | null = socket.read(2);
        if (header?.length !== 2) return;
        length = header.readUInt16BE();
        if (length < 64 || length > frameLimit) {
          socket.destroy();
          return;
        }
      }
      const frame: Buffer | null = socket.read(length);
      if (frame?.length !== length) return;
      socket.off("readable", receive);
      socket.off("end", abandon);
      void replyToRegistration(bridge, frame, socket).catch(() => socket.destroy());
    };
    socket.on("readable", receive);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not open the notification listener."));
        return;
      }
      resolve({
        port: address.port,
        close: () => new Promise<void>((done) => {
          server.close(() => done());
          for (const socket of sockets) socket.destroy();
        }),
      });
    });
  });
}

async function replyToRegistration(bridge: T3PushBridge, frame: Buffer, socket: Socket): Promise<void> {
  const deviceID = frame.subarray(0, 32).toString("latin1");
  if (!isHex(deviceID, 32)) {
    socket.destroy();
    return;
  }
  const expiresAt = frame.readUInt32BE(32);
  const request = frame.subarray(36);
  const secret = bridge.secret(deviceID, expiresAt);
  const context = Buffer.from("botto-t3-push-request-v1:" + deviceID);
  const value = decodeRegistration(JSON.parse(open(request, secret, context).toString("utf8")));
  const reply = await bridge.register(deviceID, expiresAt, value);
  const replyContext = Buffer.concat([
    Buffer.from("botto-t3-push-response-v1:" + deviceID + ":"), request.subarray(0, 12),
  ]);
  const sealed = seal(Buffer.from(JSON.stringify(reply)), secret, replyContext);
  const size = Buffer.alloc(2);
  size.writeUInt16BE(sealed.length);
  socket.end(Buffer.concat([size, sealed]), () => socket.destroy());
}
