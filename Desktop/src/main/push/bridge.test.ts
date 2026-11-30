import { createDecipheriv, createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";

import { T3PushBridge } from "./bridge.ts";
import { listenForRegistration } from "./listener.ts";
import { PhoneNotifications } from "./notifications.ts";
import { sealPreview, type PushEnvelope } from "./protocol.ts";

const origin = "https://relay.example";
const now = 1_800_000_000;
const scope = { environmentID: "my-engine", projectID: "my-project" };
const target = { token: "12".repeat(32), bundleID: "com.sree.botto", environment: "sandbox" } as const;
const initial = { scope, generation: 1, target };
const activity = {
  scope, spaceID: "originating-space", title: "Release plans", id: "run-1",
  kind: "reply", createdAt: now, expiresAt: now + 3_600, cancelled: false,
} as const;

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function setup() {
  const directory = mkdtempSync(join(tmpdir(), "botto-push-"));
  directories.push(directory);
  const file = join(directory, "bridge.json");
  const relay = new RelayFixture();
  const open = () => new T3PushBridge({ relay: origin, file, fetch: relay.send, now: () => now });
  const bridge = open();
  bridge.setScope(scope);
  const invite = () => decodeCode(bridge.makeInvitation("127.0.0.1", 1234));
  return { bridge, relay, file, open, invite };
}

interface PhoneCode {
  host: string;
  port: number;
  scope: typeof scope;
  deviceID: string;
  expiresAt: number;
  secret: string;
}

function decodeCode(code: string): PhoneCode {
  expect(code).toMatch(/^botto-push-v1\./);
  return JSON.parse(Buffer.from(code.slice("botto-push-v1.".length), "base64").toString());
}

function decrypt(box: Buffer, key: Buffer, aad: Buffer): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key, box.subarray(0, 12));
  decipher.setAAD(aad);
  decipher.setAuthTag(box.subarray(-16));
  return Buffer.concat([decipher.update(box.subarray(12, -16)), decipher.final()]);
}

// Independent client using the phone's framing, AES-GCM contexts and code fields.
async function send(code: PhoneCode, value: typeof initial | Omit<typeof initial, "target">) {
  const secret = Buffer.from(code.secret, "base64");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, nonce);
  cipher.setAAD(Buffer.from(`botto-t3-push-request-v1:${code.deviceID}`));
  const request = Buffer.concat([nonce, cipher.update(JSON.stringify(value)), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(38);
  header.writeUInt16BE(36 + request.length);
  header.write(code.deviceID, 2);
  header.writeUInt32BE(code.expiresAt, 34);
  const socket = createConnection(code.port, code.host);
  socket.setTimeout(2_000, () => socket.destroy(new Error("Phone enrollment timed out")));
  try {
    // Split the length prefix to exercise normal TCP fragmentation.
    socket.write(header.subarray(0, 1));
    socket.write(Buffer.concat([header.subarray(1), request]));
    const chunks: Buffer[] = [];
    for await (const chunk of socket) chunks.push(chunk);
    const frame = Buffer.concat(chunks);
    expect(frame.readUInt16BE()).toBe(frame.length - 2);
    const context = Buffer.concat([Buffer.from(`botto-t3-push-response-v1:${code.deviceID}:`), nonce]);
    return JSON.parse(decrypt(frame.subarray(2), secret, context).toString()) as {
      status: string;
      installationID: string;
    };
  } finally {
    socket.destroy();
  }
}

interface EventBody {
  event_id: string;
  request_id: string | null;
  targets: { device_id: string; generation: number; sealed: string }[];
}

class RelayFixture {
  methods: string[] = [];
  events: EventBody[] = [];
  wire = "";
  cancelledRequestID: string | undefined;
  retiredID: string | undefined;
  failPut = false;
  putStatus = "accepted";
  eventStatus = "accepted";

  send = async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method!;
    this.methods.push(method);
    if (method === "PUT" && this.failPut) {
      this.failPut = false;
      throw new Error("Relay unavailable");
    }
    const body = JSON.parse(String(init.body));
    const result: Record<string, unknown> = { v: 1, status: method === "PUT" ? this.putStatus : "accepted" };
    if (url.endsWith("/events")) {
      this.events.push(body);
      this.wire = String(init.body);
      result.targets = (body as EventBody).targets.map(({ device_id }) => ({
        device_id, status: device_id === this.retiredID ? "invalid_target" : this.eventStatus,
      }));
    } else if (url.endsWith("/cancellations")) {
      this.cancelledRequestID = body.request_id;
    }
    return Response.json(result);
  };
}

test("rejectsOneCharacterBundleIDBeforeSendingRegistration", async () => {
  const { bridge, relay, invite } = setup();
  const code = invite();
  const invalid = { ...initial, target: { ...target, bundleID: "a" } };
  const valid = { ...initial, target: { ...target, bundleID: "a1" } };
  expect((await bridge.register(code.deviceID, code.expiresAt, invalid)).status).toBe("retired");
  expect(relay.methods).toEqual([]);
  expect((await bridge.register(code.deviceID, code.expiresAt, valid)).status).toBe("registered");
  expect(relay.methods).toEqual(["PUT"]);
});

test("pairsOverLocalTCPAndSealsTheExactSpaceForAPNs", async () => {
  const { bridge, relay, open, file } = setup();
  const listener = await listenForRegistration(bridge, 0, "127.0.0.1");
  try {
    const phoneCode = decodeCode(bridge.makeInvitation("127.0.0.1", listener.port));
    const result = await send(phoneCode, initial);
    expect(result.status).toBe("registered");
    expect(relay.methods).toEqual(["PUT"]);
    expect(await send(phoneCode, initial)).toEqual(result);
    expect(relay.methods).toEqual(["PUT", "PUT"]);

    await bridge.publish(activity);
    const event = relay.events[0]!;
    const target = event.targets[0]!;
    const key = Buffer.from(hkdfSync("sha256", Buffer.from(phoneCode.secret, "base64"), Buffer.alloc(0),
      "botto-t3-apns-preview-v1", 32));
    const aad = Buffer.from(["botto-push:v1", result.installationID, target.device_id, "1", event.event_id].join("\n"));
    const box = Buffer.from(target.sealed, "base64");
    expect(JSON.parse(decrypt(box, key, aad).toString())).toEqual({
      v: 1, profile_id: "my-project", root_id: "originating-space", stored_id: "originating-space",
      title: "Release plans", body: "Work completed",
    });
    expect(relay.wire).not.toMatch(/originating-space|Release plans|my-project|my-engine/);
    expect(() => decrypt(box, Buffer.alloc(32), aad)).toThrow();

    const remove = { scope, generation: 2 };
    bridge.setScope(undefined);
    expect((await send(phoneCode, remove)).status).toBe("removed");
    expect((await send(phoneCode, initial)).status).toBe("retired");
    expect((await open().register(phoneCode.deviceID, phoneCode.expiresAt, remove)).status).toBe("removed");
    expect(relay.methods).toEqual(["PUT", "PUT", "POST", "POST"]);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, "utf8")).devices[phoneCode.deviceID]).toEqual({
      codeExpiry: phoneCode.expiresAt, registration: remove, confirmed: true,
    });
  } finally {
    await listener.close();
  }
});

test("accepts another enrollment after a phone disconnects mid-frame", async () => {
  const { bridge } = setup();
  const listener = await listenForRegistration(bridge, 0, "127.0.0.1");
  try {
    const frame = Buffer.alloc(4);
    frame.writeUInt16BE(64);
    for (const length of [0, 1, frame.length]) {
      const socket = createConnection(listener.port, "127.0.0.1");
      socket.setTimeout(2_000, () => socket.destroy(new Error("Incomplete enrollment was not closed")));
      await new Promise<void>((resolve, reject) => {
        socket.once("error", reject);
        socket.once("close", () => resolve());
        socket.end(frame.subarray(0, length));
      });
    }
    const code = decodeCode(bridge.makeInvitation("127.0.0.1", listener.port));
    expect((await send(code, initial)).status).toBe("registered");
  } finally {
    await listener.close();
  }
});

test("reports relay setup and listener failures separately", async () => {
  const { bridge, file } = setup();
  const listener = await listenForRegistration(bridge, 0, "127.0.0.1");
  const options = { file, port: listener.port, host: "127.0.0.1", routes: () => ({}) };
  const invalidRelay = new PhoneNotifications({ ...options, relay: "http://relay.example" });
  const takenPort = new PhoneNotifications({ ...options, relay: origin });
  try {
    expect(await invalidRelay.notificationBridgeStatus()).toEqual({ state: "setupFailed" });
    expect(await takenPort.notificationBridgeStatus()).toEqual({ state: "portUnavailable" });
  } finally {
    await Promise.all([invalidRelay.close(), takenPort.close(), listener.close()]);
  }
});

test("deviceRetirementAndCancellationSurviveAScopeDisconnect", async () => {
  const { bridge, relay, invite } = setup();
  const retired = invite();
  const keepsReceiving = invite();
  for (const code of [retired, keepsReceiving]) {
    expect((await bridge.register(code.deviceID, code.expiresAt, initial)).status).toBe("registered");
  }
  relay.retiredID = retired.deviceID;
  bridge.setScope(undefined);
  await bridge.publish(activity);
  expect(relay.events.at(-1)?.targets).toHaveLength(2);
  expect((await bridge.register(retired.deviceID, retired.expiresAt, initial)).status).toBe("retired");

  const approval = { ...activity, id: "approval", kind: "approval", expiresAt: now + 300 } as const;
  await bridge.publish(approval);
  expect(relay.events.at(-1)?.targets.map(({ device_id }) => device_id)).toEqual([keepsReceiving.deviceID]);
  const requestID = relay.events.at(-1)?.request_id;
  expect(requestID).toMatch(/^[a-f0-9]{64}$/);
  bridge.setScope(scope);
  const rotated = { scope, generation: 2, target: { ...target, token: "ab".repeat(32) } };
  relay.failPut = true;
  expect((await bridge.register(keepsReceiving.deviceID, keepsReceiving.expiresAt, rotated)).status).toBe("retry");
  bridge.setScope(undefined);
  await bridge.publish({ ...approval, cancelled: true });
  expect(relay.cancelledRequestID).toBe(requestID);

  bridge.setScope(scope);
  expect((await bridge.register(retired.deviceID, retired.expiresAt, rotated)).status).toBe("registered");
});

test("revalidationDetectsRetirementAfterRelayRetries", async () => {
  const { bridge, relay, invite } = setup();
  const code = invite();
  expect((await bridge.register(code.deviceID, code.expiresAt, initial)).status).toBe("registered");
  relay.eventStatus = "queued";
  await bridge.publish(activity);
  relay.putStatus = "revoked";
  bridge.setScope(undefined);
  expect((await bridge.register(code.deviceID, code.expiresAt, initial)).status).toBe("retired");
  expect(relay.methods).toEqual(["PUT", "POST", "PUT"]);
});

test("reuses a native bridge.json installation and its opaque Space identity", async () => {
  const { relay, file, open } = setup();
  const token = "01".repeat(32);
  const deviceID = "22".repeat(16);
  // JSONEncoder's shape for an existing confirmed device.
  writeFileSync(file, JSON.stringify({
    relay: origin, token, devices: { [deviceID]: { codeExpiry: now - 20, registration: initial, confirmed: true } },
  }));
  await open().publish({ ...activity, spaceID: "space/with/slashes" });
  expect(relay.events[0]).toMatchObject({
    event_id: "6f0853e2cc2ea03bc51059bb58be63083e8c6196dcef39912c3eddb8196e03d9",
    targets: [{ device_id: deviceID, generation: 1 }],
  });
});

test("matches the shared APNs payload boundary and falls back to routing when the full payload is too large", () => {
  const fixture = JSON.parse(readFileSync(new URL("../../../../Push/fixtures/payload-boundary.json", import.meta.url), "utf8"));
  const { sealed, ...identity } = fixture.envelope as PushEnvelope;
  const key = Buffer.from(fixture.key_base64, "base64");
  const aad = Buffer.from(fixture.aad);
  const box = Buffer.from(sealed, "base64");
  const clear = decrypt(box, key, aad);
  expect(JSON.parse(clear.toString())).toEqual(fixture.plaintext);
  expect(clear.length).toBe(fixture.expected.clear_bytes);
  expect(box.length).toBe(fixture.expected.combined_bytes);
  expect(sealed).toHaveLength(fixture.expected.sealed_characters);

  const threadID = "4".repeat(64);
  const actual = sealPreview(identity, threadID, fixture.plaintext, key);
  expect(actual).toHaveLength(fixture.expected.sealed_characters);
  expect(JSON.parse(decrypt(Buffer.from(actual, "base64"), key, aad).toString())).toEqual(fixture.plaintext);

  const payload = fixtureAPNsPayload(identity, actual, threadID);
  expect(Buffer.byteLength(payload)).toBe(fixture.expected.apns_bytes);
  const expanded = { ...fixture.plaintext, body: "\n".repeat(1024) };
  const routingOnly = sealPreview(identity, threadID, expanded, key);
  expect(JSON.parse(decrypt(Buffer.from(routingOnly, "base64"), key, aad).toString())).toEqual({
    ...fixture.plaintext, title: "", body: "",
  });
});

function fixtureAPNsPayload(identity: Omit<PushEnvelope, "sealed">, sealed: string, threadID: string) {
  return JSON.stringify({
    aps: { alert: { title: "Botto", body: "New activity" }, "mutable-content": 1, "thread-id": threadID, sound: "default" },
    botto: { ...identity, sealed },
  });
}
