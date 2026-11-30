import { randomUUID } from "node:crypto";

import { phonePairingLabel, type PhonePairing } from "../../contract/model.ts";
import { type BottoService, BottoServiceError } from "../../contract/service.ts";
import type { EngineAccess, EngineHost, EngineMethod } from "../../core/engineService.ts";
import { EngineError } from "./errors.ts";
import { pairingLinkCode, phonePairingLink, phonePairingRoutes } from "./pairing.ts";
import type { EngineSupervisor } from "./supervisor.ts";

/** How long a phone pairing link works, as BottoMac's sheet said: five minutes, once. */
export const phonePairingMinutes = 5;

/** The contract's engine operations, answered by the supervisor. The T3 client spreads these into its service. */
/**
 * The supervisor runs one `t3 pair` at a time and refuses a second. Every
 * pairing the app makes (a phone's, or its own local one) waits its turn here
 * instead, so none fails on the other and the newest request's link is the
 * newest minted.
 */
const pairingQueues = new WeakMap<EngineSupervisor, Promise<unknown>>();

function inTurn<T>(supervisor: EngineSupervisor, work: () => Promise<T>): Promise<T> {
  const next = (pairingQueues.get(supervisor) ?? Promise.resolve()).then(work);
  pairingQueues.set(
    supervisor,
    next.catch(() => {}),
  );
  return next;
}

export function engineOperations(supervisor: EngineSupervisor): Pick<BottoService, EngineMethod> {
  return {
    startEngine: (options) => supervisor.start(options),
    stopEngine: () => supervisor.stop(),
    restartEngine: () => supervisor.restart(),
    setEngineExecutable: async (path) => {
      if (typeof path !== "string") throw new BottoServiceError({ code: "invalid", message: "That isn't a path." });
      try {
        supervisor.setExecutableOverride(path);
      } catch (error) {
        if (error instanceof EngineError && error.code === "invalidExecutable") {
          throw new BottoServiceError({ code: "invalid", message: error.message });
        }
        throw error;
      }
    },
    refreshEngineRoutes: () => supervisor.refreshRoutes(),
    engineLog: async () => supervisor.log,
    pairPhone: () => inTurn(supervisor, () => pairPhone(supervisor)),
    setPairingTunnel: async (origin) => {
      if (typeof origin !== "string") throw new BottoServiceError({ code: "invalid", message: "That isn't an address." });
      try {
        supervisor.setPairingTunnel(origin);
      } catch (error) {
        if (error instanceof EngineError) throw new BottoServiceError({ code: "invalid", message: error.message });
        throw error;
      }
    },
    pairingTunnel: async () => supervisor.pairingTunnel,
  };
}

/** Finds the routes again, then mints one link that carries every route a phone can use. */
async function pairPhone(supervisor: EngineSupervisor): Promise<PhonePairing> {
  if (supervisor.engine.state !== "running") throw engineNotRunning();
  const tunnel = supervisor.pairingTunnel;
  const routes = phonePairingRoutes(await supervisor.refreshRoutes(), tunnel);
  const origins = routes.flatMap((route) => (route.origin !== undefined ? [route.origin] : []));
  if (origins.length === 0) return { routes, tunnel };
  // Counted from before T3 mints it, so the link never shows as working after it stopped.
  const issued = Date.now();
  let raw: string;
  try {
    raw = await supervisor.mintPairingLink({ label: phonePairingLabel, ttlMinutes: phonePairingMinutes });
  } catch (error) {
    if (error instanceof EngineError && error.code === "serverStopped") throw engineNotRunning();
    if (error instanceof EngineError && error.code === "pairingInProgress") {
      throw new BottoServiceError({ code: "failed", message: "Botto is already making a pairing code. Try again in a moment." });
    }
    throw error instanceof EngineError ? new BottoServiceError({ code: "failed", message: error.message }) : error;
  }
  const url = phonePairingLink(raw, origins);
  const code = url && pairingLinkCode(url);
  if (!url || !code) throw new BottoServiceError({ code: "failed", message: new EngineError("pairingFailed").message });
  const expiresAt = new Date(issued + phonePairingMinutes * 60_000).toISOString();
  return { routes, tunnel, link: { id: randomUUID(), url, code, expiresAt } };
}

function engineNotRunning(): BottoServiceError {
  return new BottoServiceError({ code: "unavailable", message: "Start Botto’s engine to pair a phone." });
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
    startupPairing: () => supervisor.takeStartupPairingLink(),
    pair: () => inTurn(supervisor, () => supervisor.mintPairingLink()),
  };
}
