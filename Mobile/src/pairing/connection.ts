import type { BottoService } from "@botto/core/contract";
import {
  connectionRoutes, encodeConnectionConfiguration, finalizePairing, PhonePairingError,
  type ConnectionConfiguration, type PairingConfirmation,
} from "@botto/core/pairing";
import { EngineBottoService, PhonePairingExchange, type CredentialStore } from "@botto/core/t3";
import { expoPlatform } from "../t3/platform";

interface RemoteService extends BottoService {
  pairingConfirmation(): PairingConfirmation | undefined;
}

export interface PairingRuntime {
  exchange: PhonePairingExchange["exchange"];
  service(configuration: ConnectionConfiguration): RemoteService;
}

export interface MountedConnection {
  readonly configuration: ConnectionConfiguration;
  readonly service: RemoteService;
}

export function createPairingRuntime(): PairingRuntime {
  const exchange = new PhonePairingExchange(expoPlatform);
  return {
    exchange: (review, options) => exchange.exchange(review, options),
    service(configuration) {
      if (!configuration.t3) throw new PhonePairingError("invalidWorkspace");
      return new EngineBottoService({
        platform: expoPlatform,
        access: { kind: "remote", routes: connectionRoutes(configuration), pairing: configuration.t3 },
      });
    },
  };
}

function checkCancellation(signal: AbortSignal) {
  if (signal.aborted) throw new PhonePairingError("cancelled");
}

export async function openPairing(
  runtime: PairingRuntime,
  credentials: CredentialStore,
  candidate: ConnectionConfiguration,
  saved: ConnectionConfiguration | undefined,
  signal: AbortSignal,
): Promise<MountedConnection> {
  return connect(runtime, candidate, signal, async (service) => {
    const confirmation = service.pairingConfirmation();
    if (!confirmation) throw new PhonePairingError("invalidWorkspace");
    const configuration = finalizePairing(candidate, confirmation, saved);
    checkCancellation(signal);
    // Saving is the commit point. If the app backgrounds during the write, the
    // saved configuration and mounted setup still have to switch together.
    await credentials.save(encodeConnectionConfiguration(configuration));
    return configuration;
  });
}

async function connect(
  runtime: PairingRuntime,
  candidate: ConnectionConfiguration,
  signal: AbortSignal,
  confirm: (service: RemoteService) => ConnectionConfiguration | Promise<ConnectionConfiguration>,
): Promise<MountedConnection> {
  checkCancellation(signal);
  const service = runtime.service(candidate);
  const cancel = () => { void service.disconnect(); };
  signal.addEventListener("abort", cancel);
  try {
    await service.connect();
    checkCancellation(signal);
    signal.removeEventListener("abort", cancel);
    return { configuration: await confirm(service), service };
  } catch (error) {
    await service.disconnect();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
