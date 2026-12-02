import type { CredentialStore } from "@botto/core/t3";
import type {
  PushInvitation, PushPairing, PushRegistration, PushRegistrationReply, PushScope, PushTarget,
} from "../../modules/botto-push";

interface NotificationDependencies {
  load(): PushPairing[];
  save(pairings: PushPairing[]): void;
  parseInvitation(code: string): PushInvitation;
  registrationTarget(token: string): PushTarget;
  requestPermission(): Promise<boolean>;
  deviceToken(): Promise<string>;
  send(registration: PushRegistration, invitation: PushInvitation): Promise<PushRegistrationReply>;
}

interface NotificationState {
  readonly pairings: readonly PushPairing[];
  readonly busy: boolean;
  readonly notice?: string;
}

const removalNotice = "Turned off on this device. Botto will retry removal when it can reach your Mac.";
const wrongWorkspace = "This code belongs to a different Botto workspace.";
const freshCode = "Copy a fresh notification code from Botto on your Mac.";
const relayUnavailable = "Your Mac couldn’t confirm the notification change with the relay. Try again.";
const pushErrorMessages = new Map([
  ["invalidCode", "Copy a notification code from Botto on your Mac."],
  ["wrongMac", wrongWorkspace],
  ["bridgeUnavailable", "Botto couldn’t reach the notification bridge. Check that your Mac is awake and reachable."],
  ["relayUnavailable", relayUnavailable],
  ["expiredCode", freshCode],
  ["invalidPayload", "Botto couldn’t verify this notification."],
  ["unavailableStorage", "Botto couldn’t open its secure notification storage. Unlock your device and try again."],
  ["tokenUnavailable", "Apple hasn’t supplied a notification address yet. Try again when connected."],
]);

export function sameScope(a: PushScope, b: PushScope | undefined): boolean {
  return a.environmentID === b?.environmentID && a.projectID === b.projectID;
}

function errorMessage(error: unknown): string {
  const code = errorCode(error);
  const message = code && pushErrorMessages.get(code);
  if (message) return message;
  return error instanceof Error ? error.message : "Botto couldn’t update notifications. Try again.";
}

function errorCode(error: unknown): string | undefined {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
}

function sameTarget(a: PushTarget, b: PushTarget): boolean {
  return a.token === b.token && a.bundleID === b.bundleID && a.environment === b.environment;
}

export class NotificationCoordinator {
  private state: NotificationState = { pairings: [], busy: false };
  private listeners = new Set<() => void>();

  constructor(private readonly dependencies: NotificationDependencies) {}

  readonly snapshot = () => this.state;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  async enable(code: string, scope: PushScope): Promise<boolean> {
    return this.run(async () => {
      this.reload();
      if (this.active(scope)) return false;
      const invitation = this.invitation(code, scope);
      if (this.state.pairings.some((item) => item.invitation.deviceID === invitation.deviceID)) {
        throw new Error(freshCode);
      }
      if (!await this.dependencies.requestPermission()) {
        throw new Error("Allow notifications in iOS Settings to get Space alerts.");
      }
      const target = this.dependencies.registrationTarget(await this.dependencies.deviceToken());
      const removed = await this.retryRemovals((item) => sameScope(item, scope), invitation);
      // The SwiftUI app and the extension share this vault. Generations start at one.
      const pairing: PushPairing = { invitation, registration: { scope, generation: 1, target }, confirmed: false };
      this.replace(pairing);
      await this.reconcile(pairing);
      this.publish({ notice: removed ? undefined : removalNotice });
      return true;
    });
  }

  updateMacAddress(code: string, scope: PushScope): Promise<boolean> {
    return this.run(async () => {
      this.reload();
      if (!this.state.pairings.some(({ invitation }) => sameScope(invitation.scope, scope))) return false;
      const address = this.invitation(code, scope);
      const removed = await this.retryRemovals((item) => sameScope(item, scope), address);
      const active = this.active(scope);
      if (active) await this.reconcile(active, address);
      this.publish({ notice: removed ? undefined : removalNotice });
      return removed;
    });
  }

  disable(scope: PushScope): Promise<boolean> {
    return this.run(() => this.retire((item) => sameScope(item, scope)));
  }

  turnOffOtherMacs(scope?: PushScope): Promise<boolean> {
    return this.run(() => this.retire((item) => !sameScope(item, scope)));
  }

  forgetConnection(credentials: CredentialStore, hasSavedSetup: boolean, isCurrent: () => boolean): Promise<boolean> {
    if (this.state.busy) {
      this.publish({ notice: "Finish updating notifications before forgetting this connection." });
      return Promise.resolve(false);
    }
    return this.run(async () => {
      if (!isCurrent()) return false;
      if (!hasSavedSetup && !this.state.pairings.some(({ registration }) => registration.target)) {
        // Welcome also needs to recover an unreadable setup when no active pairing is known.
        try { this.reload(); } catch {}
      }
      if (hasSavedSetup || this.state.pairings.some(({ registration }) => registration.target)) await this.retire(() => true);
      if (!isCurrent()) return false;
      await credentials.clear();
      if (!isCurrent()) return false;
      if (await credentials.load() !== undefined) {
        throw new Error("Botto couldn’t confirm that saved setup was removed. Try again.");
      }
      return true;
    });
  }

  resume(scope?: PushScope): Promise<boolean> {
    return this.run(async () => {
      this.reload();
      const removed = await this.retryRemovals(() => true);
      const pairing = this.active(scope);
      const refreshed = pairing && await this.refreshTarget(pairing, await this.dependencies.deviceToken());
      if (!removed) this.publish({ notice: removalNotice });
      else if (refreshed || this.state.notice === removalNotice) this.publish({ notice: undefined });
      return removed;
    });
  }

  didRegister(token: string, scope: PushScope | undefined): Promise<boolean> {
    const pairing = this.active(scope);
    if (!pairing) return Promise.resolve(false);
    return this.run(async () => {
      const refreshed = await this.refreshTarget(pairing, token);
      if (refreshed) this.publish({ notice: undefined });
      return refreshed;
    });
  }

  private invitation(code: string, scope: PushScope): PushInvitation {
    const invitation = this.dependencies.parseInvitation(code);
    if (!sameScope(invitation.scope, scope)) throw new Error(wrongWorkspace);
    return invitation;
  }

  private active(scope: PushScope | undefined): PushPairing | undefined {
    return this.state.pairings.find((item) => item.registration.target && sameScope(item.invitation.scope, scope));
  }

  private async run(operation: () => Promise<boolean>): Promise<boolean> {
    if (this.state.busy) return false;
    this.publish({ busy: true });
    try {
      return await operation();
    } catch (error) {
      this.publish({ notice: errorMessage(error) });
      return false;
    } finally {
      this.publish({ busy: false });
    }
  }

  private publish(change: Partial<NotificationState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  private reload() {
    this.publish({ pairings: this.dependencies.load() });
  }

  private persist(pairings: PushPairing[]) {
    this.dependencies.save(pairings);
    this.publish({ pairings });
  }

  private replace(pairing: PushPairing) {
    this.persist([
      ...this.state.pairings.filter((item) => item.invitation.deviceID !== pairing.invitation.deviceID),
      pairing,
    ]);
  }

  private async retire(matching: (scope: PushScope) => boolean): Promise<boolean> {
    this.reload();
    const pairings = this.state.pairings.map((pairing) => {
      const { registration, invitation } = pairing;
      if (!registration.target || !matching(invitation.scope)) return pairing;
      return {
        ...pairing, confirmed: false,
        registration: { ...registration, generation: registration.generation + 1, target: null },
      };
    });
    if (pairings.some((pairing, index) => pairing !== this.state.pairings[index])) this.persist(pairings);
    this.publish({ notice: await this.retryRemovals(matching) ? undefined : removalNotice });
    return true;
  }

  private async refreshTarget(pairing: PushPairing, token: string) {
    const target = this.dependencies.registrationTarget(token);
    if (!sameTarget(target, pairing.registration.target!)) {
      pairing = {
        ...pairing, confirmed: false,
        registration: { ...pairing.registration, generation: pairing.registration.generation + 1, target },
      };
      this.replace(pairing);
    }
    try {
      await this.reconcile(pairing);
      return true;
    } catch (error) {
      const code = errorCode(error);
      if (!pairing.confirmed || (code !== "bridgeUnavailable" && code !== "relayUnavailable")) throw error;
      return false;
    }
  }

  private async retryRemovals(matching: (scope: PushScope) => boolean, address?: PushInvitation): Promise<boolean> {
    let complete = true;
    // An acknowledgement removes its tombstone from the shared vault before moving to the next Mac.
    for (const pairing of this.state.pairings) {
      if (pairing.registration.target || !matching(pairing.invitation.scope)) continue;
      try {
        await this.reconcile(pairing, address);
      } catch {
        complete = false;
      }
    }
    return complete;
  }

  private async reconcile(pairing: PushPairing, address?: PushInvitation) {
    const { registration } = pairing;
    const invitation = address
      ? { ...pairing.invitation, host: address.host, port: address.port }
      : pairing.invitation;
    const { status, installationID } = await this.dependencies.send(registration, invitation);
    if (!/^[a-f0-9]{64}$/.test(installationID) || (pairing.installationID && pairing.installationID !== installationID)) {
      throw new Error(wrongWorkspace);
    }
    if (status === "registered" && registration.target) {
      if (!pairing.confirmed || pairing.installationID !== installationID ||
          pairing.invitation.host !== invitation.host || pairing.invitation.port !== invitation.port) {
        this.replace({ ...pairing, invitation, installationID, confirmed: true });
      }
      return;
    }
    if (status === "retired" || (status === "removed" && !registration.target)) {
      this.persist(this.state.pairings.filter((item) => item.invitation.deviceID !== invitation.deviceID));
      if (registration.target) {
        throw new Error(pairing.installationID
          ? "This device’s notification address is no longer active. Use a fresh code to turn notifications back on."
          : freshCode);
      }
      return;
    }
    if (status === "differentWorkspace") throw new Error(wrongWorkspace);
    throw Object.assign(new Error(relayUnavailable), { code: "relayUnavailable" });
  }
}
