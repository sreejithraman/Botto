import type { Engine } from "../../src/contract/model.ts";
import type { EngineSupervisor } from "../../src/main/engine/supervisor.ts";

/** Wait for the supervisor to report the outcome after starting a test engine. */
export async function waitForStartup(supervisor: EngineSupervisor): Promise<Engine> {
  const engine = supervisor.engine;
  if (engine.state !== "starting") return engine;

  return new Promise((resolve) => {
    const unsubscribe = supervisor.subscribe((event) => {
      if (event.type === "engine" && event.engine.state !== "starting") {
        unsubscribe();
        resolve(event.engine);
      }
    });
  });
}
