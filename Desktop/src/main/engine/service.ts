import { type BottoService, BottoServiceError } from "../../contract/service.ts";
import type { EngineAccess, EngineHost } from "../../core/engineService.ts";
import type { EngineSupervisor } from "./supervisor.ts";

export type EngineMethod =
  | "startEngine"
  | "stopEngine"
  | "restartEngine"
  | "setEngineExecutable"
  | "refreshEngineRoutes"
  | "engineLog";

/** The contract's engine operations, answered by the supervisor. The T3 client spreads these into its service. */
export function engineOperations(supervisor: EngineSupervisor): Pick<BottoService, EngineMethod> {
  return {
    startEngine: () => supervisor.start(),
    stopEngine: () => supervisor.stop(),
    restartEngine: () => supervisor.restart(),
    setEngineExecutable: async (path) => {
      if (typeof path !== "string") throw new BottoServiceError({ code: "invalid", message: "That isn't a path." });
      supervisor.setExecutableOverride(path);
    },
    refreshEngineRoutes: () => supervisor.refreshRoutes(),
    engineLog: async () => supervisor.log,
  };
}

/** The supervised engine as the T3 client follows and controls it. */
export function supervisedEngine(supervisor: EngineSupervisor): EngineHost {
  return {
    ...engineOperations(supervisor),
    get engine() {
      return supervisor.engine;
    },
    subscribe: (listener) => supervisor.subscribe(listener),
  };
}

/** The engine's loopback route, paired with the link `t3 serve` printed, else a fresh `t3 pair`. */
export function supervisedAccess(supervisor: EngineSupervisor): EngineAccess {
  return {
    origin: supervisor.loopbackOrigin,
    pair: async () => supervisor.takeStartupPairingLink() ?? (await supervisor.mintPairingLink()),
  };
}
