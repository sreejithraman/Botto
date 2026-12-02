import dgram from "node:dgram";
import net from "node:net";

const reservedPorts = new Set([3774, 3775]);

function guard(original) {
  return function (...args) {
    // net.createConnection passes normalized arguments to Socket.connect.
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const port = first && typeof first === "object" ? first.port : first;
    if (reservedPorts.has(Number(port))) {
      throw new Error(`Botto unit tests must use injected transport, not port ${port}.`);
    }
    return Reflect.apply(original, this, args);
  };
}

net.Socket.prototype.connect = guard(net.Socket.prototype.connect);
net.Server.prototype.listen = guard(net.Server.prototype.listen);
dgram.Socket.prototype.bind = guard(dgram.Socket.prototype.bind);
dgram.Socket.prototype.connect = guard(dgram.Socket.prototype.connect);
