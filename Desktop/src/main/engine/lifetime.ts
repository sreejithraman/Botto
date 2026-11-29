import type { App } from "electron";

import type { EngineSupervisor } from "./supervisor.ts";

/**
 * Stops the engine Botto started whenever the app ends: on Quit (after
 * anything that can refuse the quit has had its say) and on SIGTERM. Both
 * wait for the engine's whole process group to go before the app exits.
 */
export function stopEngineWhenAppEnds(app: App, supervisor: EngineSupervisor): void {
  let exiting = false;
  const stopThenExit = () => {
    if (exiting) return;
    exiting = true;
    void supervisor.stop().finally(() => app.exit(0));
  };
  app.on("will-quit", (event) => {
    if (!exiting && !supervisor.ownsProcesses) return;
    event.preventDefault();
    stopThenExit();
  });
  // As in BottoMac, SIGTERM stops the engine and exits without the quit questions.
  process.on("SIGTERM", stopThenExit);
}
