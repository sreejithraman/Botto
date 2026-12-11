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
  checkCancellation(signal);
  const service = runtime.service(candidate);
  const cancel = () => { void service.disconnect(); };
  signal.addEventListener("abort", cancel);
  try {
    await service.connect();
    checkCancellation(signal);
    signal.removeEventListener("abort", cancel);
    const confirmation = service.pairingConfirmation();
    if (!confirmation) throw new PhonePairingError("invalidWorkspace");
    const configuration = finalizePairing(candidate, confirmation, saved);
    // Saving commits the pairing even if the app backgrounds during the write.
    await credentials.save(encodeConnectionConfiguration(configuration));
    return { configuration, service };
  } catch (error) {
    await service.disconnect();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
