import type { EngineRoutes, NotificationBridgeStatus, NotificationRoute } from "../../contract/model.ts";
import { BottoServiceError } from "../../contract/service.ts";
import type { SpaceActivitySession } from "../../core/engineService.ts";
import { SpaceActivityObserver } from "./activity.ts";
import { T3PushBridge, type PushBridgeOptions } from "./bridge.ts";
import { listenForRegistration, type RegistrationListener } from "./listener.ts";
import type { PushActivity } from "./protocol.ts";

interface NotificationOptions extends PushBridgeOptions {
  readonly port: number;
  readonly host?: string;
  readonly routes: () => EngineRoutes;
}

/** Owns the TCP listener and Space observation for the lifetime of the app's engine service. */
export class PhoneNotifications {
  private readonly bridge: T3PushBridge | undefined;
  private readonly listener: Promise<RegistrationListener | undefined>;
  private readonly observer: SpaceActivityObserver;
  private readonly queued: PushActivity[] = [];
  private session: SpaceActivitySession | undefined;
  private sending = false;
  private closed = false;

  constructor(private readonly options: NotificationOptions) {
    let listener: Promise<RegistrationListener | undefined> = Promise.resolve(undefined);
    try {
      this.bridge = new T3PushBridge(options);
      listener = listenForRegistration(this.bridge, options.port, options.host).catch(() => undefined);
    } catch {
      // A bad relay configuration or unreadable bridge file does not prevent the engine from starting.
    }
    this.listener = listener;
    const clock = options.now;
    this.observer = new SpaceActivityObserver((activity) => this.enqueue(activity), clock && (() => clock() * 1_000));
  }

  onSpaceActivity(session: SpaceActivitySession | undefined): void {
    if (!this.bridge || this.closed) return;
    this.session = session;
    this.bridge.setScope(session?.scope);
    this.observer.update(session);
  }

  async notificationBridgeStatus(): Promise<NotificationBridgeStatus> {
    if (!this.bridge) return { state: "setupFailed" };
    if (!(await this.listener) || this.closed) return { state: "portUnavailable" };
    if (!this.session) return { state: "waitingForConnection" };
    const available = this.options.routes();
    const routes = (["lan", "tailscale"] as const).filter((route) => available[route]);
    return { state: "ready", routes };
  }

  async createNotificationPairingCode(route: NotificationRoute): Promise<string> {
    const listener = await this.listener;
    if (!this.bridge || !listener || this.closed) {
      throw new BottoServiceError({ code: "unavailable", message: "Phone notifications are unavailable." });
    }
    if (!this.session) throw new BottoServiceError({ code: "disconnected", message: "Botto isn't connected." });
    const address = (route === "lan" || route === "tailscale") && this.options.routes()[route];
    const host = address && URL.parse(address)?.hostname;
    if (!host) throw new BottoServiceError({ code: "invalid", message: "That notification route is unavailable." });
    return this.bridge.makeInvitation(host, listener.port);
  }

  async close(): Promise<void> {
    this.onSpaceActivity(undefined);
    this.closed = true;
    this.queued.length = 0;
    await (await this.listener)?.close();
  }

  private enqueue(activity: PushActivity): void {
    if (this.queued.length === 256) this.queued.shift();
    this.queued.push(activity);
    if (this.sending) return;
    this.sending = true;
    void this.publishQueued();
  }

  private async publishQueued(): Promise<void> {
    try {
      const bridge = this.bridge;
      if (!bridge) return;
      for (let next = this.queued.shift(); next; next = this.queued.shift()) await bridge.publish(next);
    } finally {
      this.sending = false;
    }
  }
}
