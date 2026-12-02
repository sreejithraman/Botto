import type { Connection, ConnectionState } from "@botto/core/contract";
import type { ConnectionConfiguration } from "@botto/core/pairing";
import type { useNotifications } from "../notifications";

/** The pairing owner supplies reactive setup data and owns the live workspace lifecycle. */
export interface SettingsConnectionSource {
  readonly saved?: Pick<ConnectionConfiguration, "id" | "serverURL" | "lastReachedRoute" | "t3">;
  readonly version?: string;
  readonly openDetails: () => void;
  readonly onEnterDemo?: () => void;
  readonly onLeaveDemo?: () => void;
}

export interface SettingsConnection extends SettingsConnectionSource {
  readonly state: ConnectionState;
  readonly reason?: Connection["reason"];
  readonly reconnect: () => Promise<void>;
}

export type SettingsNotificationActions = Pick<ReturnType<typeof useNotifications>,
  "hasOtherMacs" | "busy" | "notice" | "turnOffOtherMacs" | "forgetConnection"
>;
