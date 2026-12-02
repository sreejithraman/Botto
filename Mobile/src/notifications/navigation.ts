import type { BottoService } from "@botto/core/contract";
import type { PushNotificationDestination, PushScope } from "../../modules/botto-push";
import { sameScope } from "./coordinator";

type Destination = PushNotificationDestination["destination"];
type Payload = Record<string, unknown>;

export interface NotificationWorkspace {
  readonly scope?: PushScope;
  readonly service: BottoService;
  readonly ready: boolean;
  navigationVersion(): number;
  open(id: string, isCurrent: () => boolean, previousSpaceId: string | null): Promise<boolean>;
}

interface Tap {
  readonly payload: Payload;
  readonly navigationVersion: number;
  binding?: { scope: PushScope; service: BottoService };
}

export class NotificationNavigation {
  private pending?: Tap;
  private routing = false;

  constructor(
    private readonly workspace: () => NotificationWorkspace,
    private readonly authenticate: (payload: Payload, scope: PushScope) => Destination | undefined,
  ) {}

  admit(payload: Payload) {
    const { scope, service, navigationVersion } = this.workspace();
    if (scope && !this.authenticate(payload, scope)) return;
    this.pending = { payload, binding: scope ? { scope, service } : undefined, navigationVersion: navigationVersion() };
  }

  cancel() {
    this.pending = undefined;
  }

  async resume(): Promise<void> {
    if (this.routing) return;
    this.routing = true;
    try {
      let tap = this.pending;
      while (tap) {
        await this.open(tap);
        if (this.pending === tap) break;
        tap = this.pending;
      }
    } finally {
      this.routing = false;
    }
  }

  private async open(tap: Tap) {
    const { scope, service, ready, open, navigationVersion } = this.workspace();
    if (tap.navigationVersion !== navigationVersion() ||
        (tap.binding && (!sameScope(tap.binding.scope, scope) || tap.binding.service !== service))) {
      this.cancel();
      return;
    }
    if (!scope || !ready) return;

    // Bind a cold tap to the first mounted pairing, including across a reconnect.
    tap.binding ??= { scope, service };
    const destination = this.authenticate(tap.payload, scope);
    if (!destination || destination.profile_id !== scope.projectID ||
        !destination.stored_id || destination.root_id !== destination.stored_id) {
      this.cancel();
      return;
    }
    const id = destination.stored_id;
    const ownsTap = () => {
      const current = this.workspace();
      return this.pending === tap && current.service === service && sameScope(scope, current.scope) &&
        tap.navigationVersion === current.navigationVersion();
    };
    const isCurrent = () => ownsTap() && this.workspace().ready && Boolean(this.authenticate(tap.payload, scope));

    try {
      const snapshot = await service.snapshot();
      if (!isCurrent() || snapshot.connection.state !== "connected") return;
      if (snapshot.bot?.id !== scope.projectID || !snapshot.spaces.some((space) => space.id === id && !space.isArchived)) {
        this.cancel();
        return;
      }
      if (await open(id, isCurrent, snapshot.selectedSpaceId ?? null)) {
        if (this.pending === tap) this.cancel();
      }
    } catch {
      // Connection recovery or a fresh tap can retry without taking over the current Space.
    }
  }
}
