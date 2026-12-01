import { spawn } from "node:child_process";

import { expect, test } from "vitest";

import { type DisposableEngine, engineSandbox, startDisposableEngine } from "./disposableEngine.ts";

test("a disposable engine changes ports if its chosen port is already bound", { timeout: 60_000 }, async () => {
  const sandbox = await engineSandbox();
  const occupiedPort = sandbox.port;
  // Bind without listening, so the supervisor's connection probe misses the
  // collision and the pinned T3 process reports EADDRINUSE when it starts.
  const blocker = spawn("python3", ["-u", "-c", [
    "import socket, sys",
    "with socket.socket() as sock:",
    "    sock.bind(('0.0.0.0', int(sys.argv[1])))",
    "    print('bound')",
    "    sys.stdin.read()",
  ].join("\n"), String(occupiedPort)], { stdio: ["pipe", "pipe", "inherit"] });
  const closed = new Promise<void>((resolve) => blocker.once("close", () => resolve()));
  let engine: DisposableEngine | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      blocker.stdout.once("data", () => resolve());
      blocker.once("error", reject);
      blocker.once("exit", (code) => reject(new Error(`Port blocker exited with status ${code}.`)));
    });
    engine = await startDisposableEngine(sandbox);
    expect(engine.port).not.toBe(occupiedPort);
    expect(engine.port).toBe(sandbox.port);
    expect(engine.origin).toBe(sandbox.origin);
    expect(engine.supervisor.engine.state).toBe("running");
    await engine.setDefaultModel();
  } finally {
    blocker.stdin.destroy();
    try {
      await engine?.stop();
    } finally {
      await closed;
      sandbox.remove();
    }
  }
});
