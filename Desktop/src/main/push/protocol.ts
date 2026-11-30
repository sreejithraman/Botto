import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

import { asObject } from "../../core/wire.ts";

export interface PushScope {
  readonly environmentID: string;
  readonly projectID: string;
}

export interface Registration {
  readonly scope: PushScope;
  readonly generation: number;
  readonly target?: {
    readonly token: string;
    readonly bundleID: string;
    readonly environment: "sandbox" | "production";
  };
}

export type RegistrationStatus = "registered" | "removed" | "retry" | "differentWorkspace" | "retired";
export type PushKind = "reply" | "approval" | "question" | "failure";

export interface PushActivity {
  readonly scope: PushScope;
  readonly spaceID: string;
  readonly title: string;
  readonly id: string;
  readonly kind: PushKind;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly cancelled: boolean;
}

export interface PushEnvelope {
  readonly v: 1;
  readonly installation_id: string;
  readonly device_id: string;
  readonly generation: number;
  readonly event_id: string;
  readonly kind: PushKind;
  readonly expires_at: number;
  readonly sealed: string;
}

interface PushPreview {
  readonly v: 1;
  readonly title: string;
  readonly body: string;
  readonly profile_id: string;
  readonly root_id: string;
  readonly stored_id: string;
}

export function isHex(value: unknown, length: number): value is string {
  return typeof value === "string" && value.length === length && !/[^0-9a-f]/.test(value);
}

export function sameScope(a: PushScope | undefined, b: PushScope): boolean {
  return a?.environmentID === b.environmentID && a.projectID === b.projectID;
}

/** Swift Codable omits an absent target on removal and also accepts JSON null. */
export function decodeRegistration(value: unknown): Registration {
  const registration = asObject(value);
  const scope = asObject(registration?.["scope"]);
  const environmentID = scope?.["environmentID"];
  const projectID = scope?.["projectID"];
  const generation = registration?.["generation"];
  if (typeof environmentID !== "string" || typeof projectID !== "string"
      || typeof generation !== "number" || !Number.isInteger(generation)) {
    throw new Error("Invalid notification registration.");
  }
  const decoded = { scope: { environmentID, projectID }, generation };
  if (registration?.["target"] == null) return decoded;
  const target = asObject(registration["target"]);
  const token = target?.["token"];
  const bundleID = target?.["bundleID"];
  const environment = target?.["environment"];
  if (typeof token !== "string" || typeof bundleID !== "string"
      || (environment !== "sandbox" && environment !== "production")) {
    throw new Error("Invalid notification target.");
  }
  return { ...decoded, target: { token, bundleID, environment } };
}

export function seal(clear: Buffer, key: Buffer, aad: Buffer): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(aad);
  return Buffer.concat([nonce, cipher.update(clear), cipher.final(), cipher.getAuthTag()]);
}

export function open(box: Buffer, key: Buffer, aad: Buffer): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key, box.subarray(0, 12));
  decipher.setAAD(aad);
  decipher.setAuthTag(box.subarray(-16));
  return Buffer.concat([decipher.update(box.subarray(12, -16)), decipher.final()]);
}

export function previewKey(secret: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), "botto-t3-apns-preview-v1", 32));
}

/** Match the relay's full APNs payload budget before submitting a target. */
export function sealPreview(
  envelope: Omit<PushEnvelope, "sealed">,
  threadID: string,
  preview: PushPreview,
  key: Buffer,
): string {
  const { profile_id, root_id, stored_id } = preview;
  for (const id of [profile_id, root_id, stored_id]) {
    if (!id || Buffer.byteLength(id) > 512 || /[\p{Cc}\p{Cf}]/u.test(id)) {
      throw new Error("Invalid notification destination.");
    }
  }
  const aad = Buffer.from([
    "botto-push:v1", envelope.installation_id, envelope.device_id, envelope.generation, envelope.event_id,
  ].join("\n"));
  const overhead = Buffer.byteLength(JSON.stringify({
    aps: { alert: { title: "Botto", body: "New activity" }, "mutable-content": 1, "thread-id": threadID, sound: "default" },
    botto: { ...envelope, sealed: "" },
  }));
  const fits = (clear: Buffer) => {
    const combined = clear.length + 28;
    return combined <= 3_072 && overhead + 4 * Math.ceil(combined / 3) <= 4_096;
  };
  const clear = Buffer.from(JSON.stringify(preview));
  if (Buffer.byteLength(preview.title) <= 160 && Buffer.byteLength(preview.body) <= 1_024 && fits(clear)) {
    return seal(clear, key, aad).toString("base64");
  }
  const routing = Buffer.from(JSON.stringify({ ...preview, title: "", body: "" }));
  if (!fits(routing)) throw new Error("Notification routing exceeds the payload limit.");
  return seal(routing, key, aad).toString("base64");
}
