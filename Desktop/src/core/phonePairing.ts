/**
 * Tells when a phone used a pairing link this app minted, from T3's access
 * stream (`subscribeAuthAccess`). A device that redeems a link gets a new
 * client session under the link's label, and phone links carry
 * `phonePairingLabel`, so a new session with that label is a phone pairing.
 * (T3 doesn't stream links that `t3 pair` mints from its own process, so the
 * links themselves can't be followed.)
 */
import { type PairingLink, phonePairingLabel } from "@botto/core/contract";
import { asObject, type JsonObject, objects, text } from "@botto/core/t3";

/**
 * How long past its shown expiry a link still counts. The expiry Desktop shows
 * is counted from before `t3 pair` ran, so T3's own ends up to a mint later.
 */
export const phonePairingGraceMs = 15_000;

/** Whether T3's client sessions hold a phone's: one under the phone label that hasn't expired. */
export function hasPhoneSession(sessions: unknown, now: number): boolean {
  return objects(sessions).some(
    (session) => asObject(session["client"])?.["label"] === phonePairingLabel && Date.parse(text(session["expiresAt"]) ?? "") > now,
  );
}

interface Minted {
  readonly id: string;
  /** When this app had the link, by its own clock; a phone's session can't begin before. */
  readonly mintedAt: number;
  /** When it stops counting, grace included. */
  readonly expiresAt: number;
}

/** A phone session can be stamped a moment before this app hears the link back. */
const clockSkewMs = 2_000;

export class PhonePairingWatch {
  /** Minted links no phone has used yet, oldest first. */
  private minted: Minted[] = [];
  /** Client sessions T3 already listed. */
  private known = new Set<string>();

  constructor(
    private readonly paired: (linkId: string) => void,
    private readonly now: () => number,
  ) {}

  /** Whether any minted link can still be used, so the stream is worth following. */
  get waiting(): boolean {
    const now = this.now();
    this.minted = this.minted.filter((link) => link.expiresAt > now);
    return this.minted.length > 0;
  }

  /** When the last minted link stops counting, if any can still be used. */
  get lastExpiry(): number | undefined {
    return this.waiting ? Math.max(...this.minted.map((link) => link.expiresAt)) : undefined;
  }

  /** A link `pairPhone` just minted. */
  mint(link: PairingLink): void {
    const expiresAt = Date.parse(link.expiresAt);
    if (Number.isFinite(expiresAt)) this.minted.push({ id: link.id, mintedAt: this.now(), expiresAt: expiresAt + phonePairingGraceMs });
  }

  /**
   * One item of T3's access stream. A session it hasn't listed before under
   * the phone label is a phone that used a link, whether it arrives as an
   * update or in the snapshot that follows a reconnect.
   */
  apply(item: JsonObject): void {
    switch (item["type"]) {
      case "snapshot": {
        const sessions = objects(asObject(item["payload"])?.["clientSessions"]);
        const fresh = sessions.filter((session) => !this.known.has(text(session["sessionId"]) ?? ""));
        this.known = new Set(sessions.flatMap((session) => text(session["sessionId"]) ?? []));
        for (const session of fresh.sort((a, b) => issued(a) - issued(b))) this.consider(session);
        return;
      }
      case "clientUpserted": {
        const session = asObject(item["payload"]);
        const id = text(session?.["sessionId"]);
        if (!session || id === undefined || this.known.has(id)) return;
        this.known.add(id);
        this.consider(session);
        return;
      }
    }
  }

  /**
   * A new session under the phone label used the newest link that existed and
   * still worked when it began. Older links shown and replaced on this computer
   * usually aren't the one scanned, and the window treats any link it minted the same.
   */
  private consider(session: JsonObject): void {
    const issuedAt = issued(session);
    if (asObject(session["client"])?.["label"] !== phonePairingLabel || !Number.isFinite(issuedAt)) return;
    const match = this.minted.filter((minted) => minted.mintedAt - clockSkewMs <= issuedAt && issuedAt < minted.expiresAt).at(-1);
    if (!match) return;
    this.minted = this.minted.filter((minted) => minted !== match);
    this.paired(match.id);
  }
}

function issued(session: JsonObject): number {
  return Date.parse(text(session["issuedAt"]) ?? "");
}
