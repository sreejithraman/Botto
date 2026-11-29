import type { ServiceSnapshot } from "../../contract/model.ts";
import {
  type BottoEvent,
  type BottoService,
  BottoServiceError,
  type BottoServiceMethod,
  bottoServiceMethods,
} from "../../contract/service.ts";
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

/**
 * The service for `BOTTO_DESKTOP_SERVICE=engine` until the T3 client exists:
 * the engine runs, and every bot operation reports that Botto isn't connected.
 */
export function engineOnlyService(supervisor: EngineSupervisor): BottoService {
  const disconnected = async () => {
    throw new BottoServiceError({ code: "disconnected", message: "Botto can't talk to the engine yet." });
  };
  const operations = Object.fromEntries(bottoServiceMethods.map((method) => [method, disconnected])) as Record<
    BottoServiceMethod,
    () => Promise<never>
  >;
  return {
    ...operations,
    ...engineOperations(supervisor),
    snapshot: async (): Promise<ServiceSnapshot> => ({
      engine: supervisor.engine,
      connection: { state: "disconnected" },
      spaces: [],
    }),
    subscribe: (listener: (event: BottoEvent) => void) => supervisor.subscribe(listener),
  };
}
