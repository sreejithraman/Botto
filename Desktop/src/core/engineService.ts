import {
  EngineBottoService as CoreService,
  type CredentialStore, type LocalEngineAccess, type EngineServiceOptions as CoreOptions, type Platform,
} from "@botto/core/t3";
import { nodePlatform } from "./network.ts";
import { T3OneOffModelCalls } from "./oneOffModelCall.ts";

export type { CredentialStore, EngineHost, EngineMethod, SpaceActivitySession } from "@botto/core/t3";

export interface EngineServiceOptions extends Omit<CoreOptions, "access" | "platform" | "oneOffModelCalls"> {
  readonly access: Omit<LocalEngineAccess, "kind" | "credentials">;
  readonly credentials: CredentialStore;
  readonly oneOffModelCalls?: Pick<T3OneOffModelCalls, "run" | "sweep">;
  readonly openSocket?: Platform["openSocket"];
}

/** Supplies Desktop's Node transport and model adapter to the shared service. */
export class EngineBottoService extends CoreService {
  constructor(options: EngineServiceOptions) {
    super({
      ...options,
      access: { ...options.access, kind: "local", credentials: options.credentials },
      platform: { ...nodePlatform, openSocket: options.openSocket ?? nodePlatform.openSocket },
      oneOffModelCalls: options.oneOffModelCalls ?? new T3OneOffModelCalls(),
    });
  }
}
