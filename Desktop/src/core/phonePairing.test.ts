import { describe, expect, test } from "vitest";

import { phonePairingLabel } from "@botto/core/contract";
import { hasPhoneSession, PhonePairingWatch } from "@botto/core/pairing";

const minute = 60_000;
const start = Date.parse("2026-11-30T10:00:00Z");

function watch() {
  const paired: string[] = [];
  let now = start;
  const subject = new PhonePairingWatch((id) => paired.push(id), () => now);
  return { subject, paired, advance: (ms: number) => (now += ms) };
}

/** A client session as T3's access stream lists it. */
const session = (sessionId: string, issuedAt: number, label: string = phonePairingLabel) => ({
  sessionId,
  subject: "one-time-token",
  method: "bearer-access-token",
  client: { label, deviceType: "mobile" },
  issuedAt: new Date(issuedAt).toISOString(),
  connected: true,
  current: false,
});
const minted = (id: string, issuedAt: number) => ({ id, url: "", code: "", expiresAt: new Date(issuedAt + 5 * minute).toISOString() });
const upserted = (payload: object) => ({ version: 1, revision: 2, type: "clientUpserted", payload });

describe("PhonePairingWatch", () => {
  test("a new session under the phone label is a phone that used the link", () => {
    const { subject, paired } = watch();
    subject.apply({ type: "snapshot", payload: { pairingLinks: [], clientSessions: [session("desktop", start - minute, "t3 pair")] } });
    subject.mint(minted("ours", start));
    expect(subject.waiting).toBe(true);
    subject.apply(upserted(session("phone", start + minute)));
    expect(paired).toEqual(["ours"]);
    expect(subject.waiting).toBe(false);
    // The same session reconnecting says nothing more.
    subject.mint(minted("next", start + minute));
    subject.apply(upserted(session("phone", start + minute)));
    expect(paired).toEqual(["ours"]);
  });

  test("another client's session, one already listed, or one after the link expired says nothing", () => {
    const { subject, paired, advance } = watch();
    subject.apply({ type: "snapshot", payload: { pairingLinks: [], clientSessions: [session("earlier-phone", start - minute)] } });
    subject.mint(minted("ours", start));
    subject.apply(upserted(session("earlier-phone", start + minute)));
    subject.apply(upserted(session("desktop", start + minute, "t3 pair")));
    subject.apply(upserted(session("late-phone", start + 6 * minute)));
    expect(paired).toEqual([]);
    advance(6 * minute);
    expect(subject.waiting).toBe(false);
  });

  test("a phone pairs with the newest link that still works", () => {
    const { subject, paired } = watch();
    subject.apply({ type: "snapshot", payload: { pairingLinks: [], clientSessions: [] } });
    subject.mint(minted("first", start));
    subject.mint(minted("fresh", start + minute));
    subject.apply(upserted(session("phone-1", start + 2 * minute)));
    expect(paired).toEqual(["fresh"]);
    subject.apply(upserted(session("phone-2", start + 3 * minute)));
    expect(paired).toEqual(["fresh", "first"]);
  });

  test("a phone that paired while the stream was down is found in the next snapshot", () => {
    const { subject, paired, advance } = watch();
    subject.apply({ type: "snapshot", payload: { pairingLinks: [], clientSessions: [session("old-phone", start - minute)] } });
    subject.mint(minted("ours", start));
    advance(2 * minute);
    // Reconnected: the snapshot lists the old phone, the desktop, and the phone that paired meanwhile.
    subject.apply({
      type: "snapshot",
      payload: { pairingLinks: [], clientSessions: [session("old-phone", start - minute), session("desktop", start + minute, "t3 pair"), session("phone", start + minute)] },
    });
    expect(paired).toEqual(["ours"]);
  });

  test("a phone session from before a link was minted isn't that link's", () => {
    const { subject, paired, advance } = watch();
    advance(minute);
    subject.mint(minted("ours", start + minute));
    subject.apply({ type: "snapshot", payload: { pairingLinks: [], clientSessions: [session("earlier", start)] } });
    expect(paired).toEqual([]);
  });
});

describe("hasPhoneSession", () => {
  const session = (label: string, expiresAt: number) => ({ sessionId: label, client: { label }, expiresAt: new Date(expiresAt).toISOString() });
  test("a live session under the phone label is a paired phone (W13-F3)", () => {
    expect(hasPhoneSession([session("t3 pair", start + minute), session(phonePairingLabel, start + minute)], start)).toBe(true);
  });
  test("other clients, an expired phone session, or nothing at all are not", () => {
    expect(hasPhoneSession([session("t3 pair", start + minute)], start)).toBe(false);
    expect(hasPhoneSession([session(phonePairingLabel, start - minute)], start)).toBe(false);
    expect(hasPhoneSession(undefined, start)).toBe(false);
  });
});
