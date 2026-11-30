import { describe, expect, it } from "vitest";

import type { RunFailure } from "../../../../contract/model.ts";
import { type FailureInput, failureWords, pointsToProviderHelp } from "./failure.ts";

const now = new Date("2026-11-30T12:00:00Z");
const words = (failure: RunFailure, fields: Partial<FailureInput> = {}) =>
  failureWords({
    failure,
    providerName: "Claude",
    signInCommand: "claude auth login",
    providerHelp: false,
    signInNeeded: false,
    now,
    locale: "en-US",
    timeZone: "UTC",
    ...fields,
  });

describe("failureWords (W34)", () => {
  it.each([
    ["usageLimit", "I’ve reached Claude’s usage limit for now.", "Wait a while and send your message again, or choose another model for this Space."],
    ["connection", "I couldn’t reach Claude.", "Check this Mac’s internet connection, then send your message again."],
    ["permission", "Claude needs you to sign in again.", "Run claude auth login in Terminal, then send your message again."],
    ["request", "Claude couldn’t take this message.", "Try it shorter or with fewer files, or choose another model for this Space."],
    ["provider", "Claude stopped before it could answer.", "Send your message again. If it keeps happening, the details say what Claude reported."],
    ["unknown", "Something went wrong, so I stopped.", "Send your message again."],
  ] as const)("says why a %s failure happened and what to do", (reason, title, next) => {
    expect(words({ reason })).toEqual({ title, next });
  });

  it("names the model when Botto can't name the provider", () => {
    expect(words({ reason: "connection" }, { providerName: undefined }).title).toBe("I couldn’t reach the model.");
    expect(words({ reason: "permission" }, { providerName: undefined, signInCommand: undefined })).toEqual({
      title: "The model needs you to sign in again.",
      next: "Sign in to the model again, then send your message again.",
    });
  });

  it("says when a usage limit resets: today, another day, or already", () => {
    expect(words({ reason: "usageLimit", resetAt: "2026-11-30T15:40:00Z" }).next).toBe(
      "It resets at 3:40 PM. Send your message again then, or choose another model for this Space.",
    );
    expect(words({ reason: "usageLimit", resetAt: "2026-12-01T09:05:00Z" }).next).toBe(
      "It resets Tuesday at 9:05 AM. Send your message again then, or choose another model for this Space.",
    );
    expect(words({ reason: "usageLimit", resetAt: "2026-11-30T11:00:00Z" }).next).toBe("It should be back now. Send your message again.");
  });

  it("points to the provider guide while nothing on this Mac can answer", () => {
    expect(words({ reason: "provider" }, { providerHelp: true })).toEqual({
      title: "I need Claude or Codex on this Mac to answer.",
      next: "Set one up, then send your message again.",
      fix: "providerHelp",
    });
    expect(words({ reason: "permission" }, { providerHelp: true, signInNeeded: true })).toMatchObject({
      title: "I can’t answer until you sign in to Claude or Codex.",
      fix: "providerHelp",
    });
    // A dropped connection or a usage limit is still that, even then.
    expect(words({ reason: "connection" }, { providerHelp: true }).fix).toBeUndefined();
    expect(words({ reason: "usageLimit" }, { providerHelp: true }).fix).toBeUndefined();
  });
});

describe("pointsToProviderHelp (W34)", () => {
  it("is the one rule for whether a failure carries the guide, so the Space's line steps aside only then", () => {
    for (const reason of ["provider", "permission", "request", "unknown"] as const) {
      expect(pointsToProviderHelp({ reason }, true)).toBe(true);
      expect(words({ reason }, { providerHelp: true }).fix).toBe("providerHelp");
    }
    for (const reason of ["connection", "usageLimit"] as const) {
      expect(pointsToProviderHelp({ reason }, true)).toBe(false);
      expect(words({ reason }, { providerHelp: true }).fix).toBeUndefined();
    }
    expect(pointsToProviderHelp({ reason: "provider" }, false)).toBe(false);
    expect(pointsToProviderHelp(undefined, true)).toBe(false);
  });
});
