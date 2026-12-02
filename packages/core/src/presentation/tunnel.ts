/**
 * Checks a typed tunnel address before it's saved, so the fix shows as the
 * person types it wrong. It only names problems the host would refuse anyway;
 * the host's own check (`setPairingTunnel`) has the last word.
 */

import { parseAddress } from "../runtime.ts";

const example = "https://botto.example.com";

/** Why `input` can't be saved, in words that say how to fix it; undefined when it may be. Empty removes the tunnel. */
export function tunnelProblem(input: string): string | undefined {
  const text = input.trim();
  if (text === "") return undefined;
  if (/\s/u.test(text)) return "Take out the spaces. A web address has none.";
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/u.exec(text)?.[1]?.toLowerCase();
  if (scheme === undefined || !text.includes("://")) return `Start it with https://, such as ${example}.`;
  if (scheme === "http") return "Use https://. Phones reach a tunnel only over HTTPS.";
  if (scheme !== "https") return `Use an https:// address, such as ${example}.`;
  const url = parseAddress(text);
  if (!url || url.hostname === "") return `That isn’t a web address. Enter one such as ${example}.`;
  if (url.username !== "" || url.password !== "") return "Leave out the name and password before the @.";
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "" || /[?#]/u.test(text)) {
    return `Enter only the address, with nothing after it, such as ${example}.`;
  }
  return undefined;
}
