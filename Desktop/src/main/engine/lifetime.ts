import type { App } from "electron";

import { quitTrace } from "../quitTrace.ts";
import type { EngineSupervisor } from "./supervisor.ts";

/**
 * Stops the engine Botto started whenever the app ends: on Quit (after
 * anything that can refuse the quit has had its say) and on SIGTERM. Both
 * hold the exit until every process group Botto started is gone, including
 * one still stopping from an earlier Stop or Restart.
 */
export function stopEngineWhenAppEnds(
  app: App, supervisor: Pick<EngineSupervisor, "close">,
  closeNotifications?: () => Promise<void>, quitReady?: () => void,
): { readonly exiting: boolean } {
  let exiting = false;
  const stopThenExit = (onQuitReady?: () => void) => {
    if (exiting) return;
    exiting = true;
    // app.exit skips will-quit, so this runs once.
    quitTrace?.("engine.stopping");
    void Promise.allSettled([supervisor.close(), closeNotifications?.()]).then(([engine, notifications]) => {
      if (engine.status === "rejected") console.error("Stopping the engine failed:", engine.reason);
      if (notifications.status === "rejected") console.error("Stopping phone notifications failed.");
      quitTrace?.("engine.stopped", { engine: engine.status, notifications: notifications.status });
      if (engine.status === "fulfilled" && notifications.status === "fulfilled") onQuitReady?.();
      app.exit(0);
    });
  };
  app.on("will-quit", (event) => {
    event.preventDefault();
    stopThenExit(quitReady);
  });
  // As in BottoMac, SIGTERM stops the engine and exits without the quit questions.
  process.on("SIGTERM", () => stopThenExit());
  return {
    get exiting() {
      return exiting;
    },
  };
}
