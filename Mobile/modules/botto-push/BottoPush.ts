import { requireNativeModule } from "expo";

export type PushErrorCode =
  | "bridgeUnavailable"
  | "invalidCode"
  | "invalidPayload"
  | "tokenUnavailable"
  | "unavailableStorage"
  | "wrongMac";

export interface PushScope {
  environmentID: string;
  projectID: string;
}

export interface PushInvitation {
  host: string;
  port: number;
  scope: PushScope;
  deviceID: string;
  expiresAt: number;
  secret: string;
}

export interface PushTarget {
  token: string;
  bundleID: string;
  environment: "sandbox" | "production";
}

export interface PushRegistration {
  scope: PushScope;
  generation: number;
  target?: PushTarget | null;
}

export interface PushPairing {
  invitation: PushInvitation;
  registration: PushRegistration;
  installationID?: string | null;
  confirmed: boolean;
}

export interface PushRegistrationReply {
  status: "registered" | "removed" | "retry" | "differentWorkspace" | "retired";
  installationID: string;
}

export interface PushNotificationDestination {
  installationID: string;
  deviceID: string;
  destination: {
    profile_id: string;
    root_id: string;
    stored_id: string;
  };
}

interface NativeBottoPush {
  loadPairings(): string;
  savePairings(json: string): void;
  retireLegacyPairing(): void;
  parseInvitation(code: string): string;
  registrationTarget(token: string): string;
  sendRegistration(registration: string, invitation: string): Promise<string>;
  decryptNotification(payload: string, scope: string, allowExpired: boolean): string | null;
}

const native = requireNativeModule<NativeBottoPush>("BottoPush");

const BottoPush = {
  loadPairings(): PushPairing[] {
    return JSON.parse(native.loadPairings());
  },
  savePairings(pairings: PushPairing[]): void {
    native.savePairings(JSON.stringify(pairings));
  },
  retireLegacyPairing(): void {
    native.retireLegacyPairing();
  },
  parseInvitation(code: string): PushInvitation {
    return JSON.parse(native.parseInvitation(code));
  },
  registrationTarget(token: string): PushTarget {
    return JSON.parse(native.registrationTarget(token));
  },
  async sendRegistration(registration: PushRegistration, invitation: PushInvitation): Promise<PushRegistrationReply> {
    return JSON.parse(await native.sendRegistration(JSON.stringify(registration), JSON.stringify(invitation)));
  },
  /** On iOS, pass the raw APNs userInfo from the push trigger's request.trigger.payload. */
  decryptNotification(
    payload: Record<string, unknown>,
    scope: PushScope,
    allowExpired: boolean,
  ): PushNotificationDestination | null {
    const result = native.decryptNotification(JSON.stringify(payload), JSON.stringify(scope), allowExpired);
    return result === null ? null : JSON.parse(result);
  },
};

export default BottoPush;
