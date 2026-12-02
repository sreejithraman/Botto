import { EventEmitter } from "node:events";
import type { App } from "electron";
import { expect, it, vi, type TestContext } from "vitest";

import { stopEngineWhenAppEnds } from "./lifetime.ts";

function world({ onTestFinished }: TestContext) {
  const app = Object.assign(new EventEmitter(), { exit: vi.fn() });
  const engine = Promise.withResolvers<void>();
  const notifications = Promise.withResolvers<void>();
  const quitReady = vi.fn();
  const before = process.listeners("SIGTERM");
  stopEngineWhenAppEnds(app as unknown as App, { close: () => engine.promise }, () => notifications.promise, quitReady);
  const sigterm = process.listeners("SIGTERM").find((listener) => !before.includes(listener))!;
  onTestFinished(() => { process.off("SIGTERM", sigterm); });
  return { app, engine, notifications, quitReady, sigterm };
}

it("allows the post-Quit deadline only after engine and notification shutdown finish", async (context) => {
  const { app, engine, notifications, quitReady } = world(context);
  const preventDefault = vi.fn();
  app.emit("will-quit", { preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
  app.emit("will-quit", { preventDefault });
  expect(quitReady).not.toHaveBeenCalled();
  engine.resolve();
  await engine.promise;
  expect(quitReady).not.toHaveBeenCalled();
  expect(app.exit).not.toHaveBeenCalled();

  notifications.resolve();
  await vi.waitFor(() => expect(app.exit).toHaveBeenCalledWith(0));
  expect(quitReady).toHaveBeenCalledOnce();
  expect(quitReady).toHaveBeenCalledBefore(app.exit);
});

it("finishes SIGTERM without allowing the ordinary Quit deadline", async (context) => {
  const { app, engine, notifications, quitReady, sigterm } = world(context);
  sigterm("SIGTERM");
  engine.resolve();
  notifications.resolve();
  await vi.waitFor(() => expect(app.exit).toHaveBeenCalledWith(0));
  expect(quitReady).not.toHaveBeenCalled();
});
