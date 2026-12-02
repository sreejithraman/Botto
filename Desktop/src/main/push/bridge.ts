import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { asObject } from "@botto/core/t3";
import {
  decodeRegistration, isHex, previewKey, sameScope, sealPreview,
  type PushActivity, type PushEnvelope, type PushScope, type Registration, type RegistrationStatus,
} from "./protocol.ts";

interface Device {
  readonly codeExpiry: number;
  readonly registration: Registration;
  readonly confirmed: boolean;
  readonly providerRetired?: boolean;
}

/** The Codable shape shared with BottoMac. Keep the token as hex text, including when using it as a key. */
interface State {
  readonly relay: string;
  readonly token: string;
  readonly devices: Readonly<Record<string, Device>>;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface PushBridgeOptions {
  readonly relay: string;
  readonly file: string;
  readonly fetch?: Fetch;
  readonly now?: () => number;
}

interface RelayReply {
  readonly status: string;
  readonly targets: readonly { device_id: string; status: string }[];
}

const messages = { reply: "Work completed", approval: "Approval requested", question: "Question for you" } as const;

export class T3PushBridge {
  readonly installationID: string;
  private readonly busy = new Set<string>();
  private readonly now: () => number;
  private readonly fetch: Fetch;
  private scope: PushScope | undefined;
  private state: State;

  constructor(private readonly options: PushBridgeOptions) {
    const relay = URL.parse(options.relay);
    if (!relay || relay.protocol !== "https:" || !/^https:\/\/[^/?#@\s\\]+\/?$/.test(options.relay)) {
      throw new Error("Invalid notification relay.");
    }
    this.fetch = options.fetch ?? fetch;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1_000));
    this.state = loadState(options.file, options.relay);
    this.installationID = createHash("sha256").update(this.state.token).digest("hex");
  }

  setScope(scope: PushScope | undefined): void {
    this.scope = scope;
  }

  makeInvitation(host: string, port: number): string {
    if (!this.scope) throw new Error("The notification bridge has no connected workspace.");
    const deviceID = randomUUID().replaceAll("-", "");
    const expiresAt = this.now() + 300;
    const secret = this.secret(deviceID, expiresAt).toString("base64");
    const invitation = { host, port, scope: this.scope, deviceID, expiresAt, secret };
    return "botto-push-v1." + Buffer.from(JSON.stringify(invitation)).toString("base64");
  }

  secret(deviceID: string, expiresAt: number): Buffer {
    return createHmac("sha256", this.state.token).update("botto-t3-push-code-v1:" + deviceID + ":" + expiresAt).digest();
  }

  async register(deviceID: string, codeExpiry: number, registration: Registration) {
    const reply = (status: RegistrationStatus) => ({ status, installationID: this.installationID });
    const { generation, scope, target } = registration;
    if (!Number.isInteger(generation) || generation < 1 || generation > 0x7fff_ffff || (target && !validTarget(target))) {
      return reply("retired");
    }
    if (this.busy.has(deviceID)) return reply("retry");
    const previous = this.state.devices[deviceID];
    const sameRegistration = isDeepStrictEqual(previous?.registration, registration);
    const confirmedEarlier = previous?.confirmed === true && sameRegistration;
    if (previous) {
      if (previous.codeExpiry !== codeExpiry || !sameScope(previous.registration.scope, scope)) {
        return reply("differentWorkspace");
      }
      const old = previous.registration;
      if (generation < old.generation || (generation === old.generation && !sameRegistration)
          || (target && !old.target) || (target && previous.providerRetired && isDeepStrictEqual(target, old.target))) {
        return reply("retired");
      }
      if (!target && confirmedEarlier) return reply("removed");
    } else if (codeExpiry <= this.now()) {
      return reply(target ? "retired" : "removed");
    }

    if (target && (!previous || previous.providerRetired)
        && Object.values(this.state.devices).filter((device) => device.registration.target && !device.providerRetired).length >= 8) {
      return reply("retry");
    }
    // Confirmed pairings can revalidate, and phones can revoke, without an active workspace.
    if (target && !confirmedEarlier && !sameScope(this.scope, scope)) return reply("differentWorkspace");

    this.busy.add(deviceID);
    const device = { codeExpiry, registration, confirmed: false };
    try {
      if (!confirmedEarlier) this.saveDevice(deviceID, device);
      const path = "/devices/" + deviceID;
      if (target) {
        const { status } = await this.relay(path, "PUT", {
          v: 1, generation, token: target.token, bundle_id: target.bundleID, environment: target.environment,
          preferences: { replies: true, requests: true, failures: false, previews: true },
          visible_chat: null, visible_until: 0,
        });
        if (status === "revoked" || status === "stale") {
          this.saveDevice(deviceID, { ...device, providerRetired: true });
          return reply("retired");
        }
        if (status !== "accepted" && status !== "duplicate") return reply("retry");
      } else {
        const { status } = await this.relay(path + "/revoke", "POST", { v: 1, generation });
        if (!["accepted", "duplicate", "revoked"].includes(status)) return reply("retry");
      }
      if (!confirmedEarlier) this.saveDevice(deviceID, { ...device, confirmed: true });
      return reply(target ? "registered" : "removed");
    } catch {
      return reply("retry");
    } finally {
      this.busy.delete(deviceID);
    }
  }

  async publish(activity: PushActivity): Promise<void> {
    if (activity.expiresAt <= this.now()) return;
    const { scope, spaceID, kind, id, createdAt, expiresAt } = activity;
    try {
      const coordinates = [scope.environmentID, scope.projectID, spaceID];
      const requestID = kind === "reply" ? null : this.opaque(["request", ...coordinates, id]);
      const devices = Object.entries(this.state.devices).filter(([, device]) =>
        sameScope(device.registration.scope, scope) && !device.providerRetired);
      if (activity.cancelled && requestID) {
        if (devices.some(([, device]) => device.registration.target || !device.confirmed)) {
          await this.relay("/cancellations", "POST", { v: 1, request_id: requestID, expires_at: expiresAt });
        }
        return;
      }
      if (kind === "failure") return;
      const confirmed = new Map(devices.filter(([, device]) => device.confirmed && device.registration.target));
      if (confirmed.size === 0) return;
      const eventID = this.opaque(["event", kind, ...coordinates, id]);
      const threadID = this.opaque(["space", ...coordinates]);
      const preview = {
        v: 1 as const,
        title: Buffer.from(activity.title).subarray(0, 156).toString("utf8"),
        body: messages[kind], profile_id: scope.projectID, root_id: spaceID, stored_id: spaceID,
      };
      const targets = [...confirmed].map(([deviceID, device]) => {
        const envelope: Omit<PushEnvelope, "sealed"> = {
          v: 1, installation_id: this.installationID, device_id: deviceID, generation: device.registration.generation,
          event_id: eventID, kind, expires_at: expiresAt,
        };
        const key = previewKey(this.secret(deviceID, device.codeExpiry));
        return { device_id: deviceID, generation: envelope.generation, sealed: sealPreview(envelope, threadID, preview, key) };
      });
      const delivery = await this.relay("/events", "POST", {
        v: 1, event_id: eventID, thread_id: threadID, kind, request_id: requestID,
        created_at: createdAt, expires_at: expiresAt, targets,
      });
      for (const outcome of delivery.targets) {
        if (outcome.status !== "invalid_target" && outcome.status !== "revoked") continue;
        const sent = confirmed.get(outcome.device_id);
        const current = this.state.devices[outcome.device_id];
        if (current?.confirmed && isDeepStrictEqual(sent?.registration, current.registration)) {
          this.saveDevice(outcome.device_id, { ...current, confirmed: false, providerRetired: true });
        }
      }
    } catch {
      console.error("Could not submit a T3 notification to the relay.");
    }
  }

  private opaque(parts: readonly string[]): string {
    // JSONEncoder escapes forward slashes. Existing installations must keep the same relay IDs.
    const text = JSON.stringify(parts).replaceAll("/", "\\/");
    return createHmac("sha256", this.state.token).update(text).digest("hex");
  }

  private async relay(path: string, method: "POST" | "PUT", body: object): Promise<RelayReply> {
    const response = await this.fetch(new URL("/v1/installations/" + this.installationID + path, this.state.relay).href, {
      method,
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + this.state.token },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Notification relay unavailable.");
    const result = asObject(await response.json());
    if (result?.["v"] !== 1 || typeof result["status"] !== "string") throw new Error("Invalid notification relay response.");
    const targets = result["targets"] ?? [];
    if (!Array.isArray(targets)) throw new Error("Invalid notification relay targets.");
    return {
      status: result["status"],
      targets: targets.map((value: unknown) => {
        const target = asObject(value);
        if (typeof target?.["device_id"] !== "string" || typeof target["status"] !== "string") {
          throw new Error("Invalid notification relay target.");
        }
        return { device_id: target["device_id"], status: target["status"] };
      }),
    };
  }

  private saveDevice(deviceID: string, device: Device): void {
    const updated = { ...this.state, devices: { ...this.state.devices, [deviceID]: device } };
    saveState(this.options.file, updated);
    this.state = updated;
  }
}

function validTarget(target: NonNullable<Registration["target"]>): boolean {
  const { token, bundleID } = target;
  return token.length >= 32 && token.length <= 512 && token.length % 2 === 0 && isHex(token, token.length)
    && bundleID.length >= 2 && bundleID.length <= 200 && /^[A-Za-z0-9]/.test(bundleID) && !/[^A-Za-z0-9.-]/.test(bundleID);
}

function loadState(file: string, relay: string): State {
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (error) {
    if (asObject(error)?.["code"] !== "ENOENT") throw error;
    const fresh = { relay, token: randomBytes(32).toString("hex"), devices: {} };
    saveState(file, fresh);
    return fresh;
  }
  const state = asObject(JSON.parse(source));
  const token = state?.["token"];
  const devices = asObject(state?.["devices"]);
  if (state?.["relay"] !== relay || !isHex(token, 64) || !devices) throw new Error("Invalid notification bridge file.");
  return {
    relay, token,
    devices: Object.fromEntries(Object.entries(devices).map(([id, value]): [string, Device] => {
      const device = asObject(value);
      const codeExpiry = device?.["codeExpiry"];
      const confirmed = device?.["confirmed"];
      const providerRetired = device?.["providerRetired"];
      if (!isHex(id, 32) || typeof codeExpiry !== "number" || !Number.isInteger(codeExpiry)
          || typeof confirmed !== "boolean" || (providerRetired != null && typeof providerRetired !== "boolean")) {
        throw new Error("Invalid notification bridge device.");
      }
      return [id, {
        codeExpiry, confirmed, registration: decodeRegistration(device?.["registration"]),
        ...(providerRetired == null ? {} : { providerRetired }),
      }];
    })),
  };
}

function saveState(file: string, state: State): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify(state), { flag: "wx", mode: 0o600 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}
