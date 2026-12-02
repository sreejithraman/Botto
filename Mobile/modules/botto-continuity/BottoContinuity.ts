import { decodeConnectionConfiguration, encodeConnectionConfiguration } from "@botto/core/pairing";
import type { CredentialStore } from "@botto/core/t3";
import { requireNativeModule } from "expo";

export interface LegacyData {
  readonly settings: {
    readonly appearance?: string;
    readonly hapticsMode?: string;
    readonly streaming?: boolean;
  };
  readonly drafts: readonly {
    readonly profileID: string;
    readonly spaceID?: string;
    /** Provisional until the paired Mac confirms this ID as the profile’s Main Space. */
    readonly candidateSpaceID?: string;
    readonly text: string;
  }[];
}

interface NativeContinuity {
  loadConnection(): Promise<string | null>;
  saveConnection(value: string): Promise<void>;
  clearConnection(): Promise<void>;
  importLegacyData(setupID: string): Promise<string>;
}

const native = requireNativeModule<NativeContinuity>("BottoContinuity");

function connectionBytes(value: string): string {
  const configuration = decodeConnectionConfiguration(value);
  if (!configuration) throw new Error("Botto couldn’t read the saved connection configuration.");
  return encodeConnectionConfiguration(configuration);
}

export const credentialStore: CredentialStore = {
  async load() {
    const value = await native.loadConnection();
    return value == null ? undefined : connectionBytes(value);
  },
  async save(value) {
    await native.saveConnection(connectionBytes(value));
  },
  clear: () => native.clearConnection(),
};

/** Initial content for this setup. A later saved draft (including an explicit clear) takes precedence. */
export async function importLegacyData(setupID: string): Promise<LegacyData> {
  return JSON.parse(await native.importLegacyData(setupID));
}

export default { credentialStore, importLegacyData };
