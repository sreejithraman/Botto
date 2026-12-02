import type { Connection, ConnectionState } from "@botto/core/contract";
import type { ConnectionConfiguration } from "@botto/core/pairing";

/** The pairing owner supplies reactive setup data and owns retiring the saved setup. */
export interface SettingsConnectionSource {
  readonly saved?: Pick<ConnectionConfiguration, "id" | "serverURL" | "lastReachedRoute" | "t3">;
  readonly version?: string;
  readonly openDetails: () => void;
  readonly forget?: () => Promise<void>;
  readonly onEnterDemo?: () => void;
  readonly onLeaveDemo?: () => void;
}

export interface SettingsConnection extends SettingsConnectionSource {
  readonly state: ConnectionState;
  readonly reason?: Connection["reason"];
  readonly reconnect: () => Promise<void>;
}

/** The notification coordinator owns local retirement and any pending bridge removals. */
export interface SettingsNotificationActions {
  readonly hasOtherMacs: boolean;
  readonly busy: boolean;
  readonly notice?: string;
  readonly turnOffOtherMacs: () => Promise<boolean>;
  readonly forgetConnection: () => Promise<boolean>;
}
