import { describe, expect, test } from "vitest";

import { pairingOrigin } from "../../../../main/engine/pairing.ts";
import { tunnelProblem } from "./tunnel.ts";

describe("a typed tunnel address", () => {
  test.each(["", "   ", "https://botto.example.com", "https://Botto.Example.com/", " https://botto.example.com:8443 ", "https://[2001:db8::1]"])(
    "%j may be saved",
    (input) => expect(tunnelProblem(input)).toBeUndefined(),
  );

  test.each([
    ["botto.example.com", /^Start it with https:\/\//u],
    ["http://botto.example.com", /^Use https:\/\/\. Phones reach a tunnel only over HTTPS\.$/u],
    ["ftp://botto.example.com", /^Use an https:\/\/ address/u],
    ["https://", /^That isn’t a web address/u],
    ["https://me:secret@botto.example.com", /^Leave out the name and password/u],
    ["https://botto.example.com/pair", /^Enter only the address, with nothing after it/u],
    ["https://botto.example.com?x=1", /^Enter only the address/u],
    ["https://botto.example.com/#token", /^Enter only the address/u],
    ["https://botto .example.com", /^Take out the spaces/u],
  ])("%j says how to fix it", (input, words) => expect(tunnelProblem(input)).toMatch(words));

  // The check only ever refuses what the host refuses, so it never blocks a tunnel that works.
  test.each([
    "botto.example.com",
    "http://botto.example.com",
    "ftp://botto.example.com",
    "https://",
    "https://me:secret@botto.example.com",
    "https://botto.example.com/pair",
    "https://botto.example.com?x=1",
    "https://botto.example.com/#token",
  ])("%j is refused by the host too", (input) => expect(pairingOrigin(input.trim())).toBeUndefined());
});
