import { describe, expect, test } from "vitest";

import { pairingOrigin } from "@botto/core/pairing";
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
  ])("%j explains why the host would refuse the address", (input, words) => {
    expect(tunnelProblem(input)).toMatch(words);
    expect(pairingOrigin(input.trim())).toBeUndefined();
  });
});
