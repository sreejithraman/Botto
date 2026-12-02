import { receivePairingIntent } from "../src/pairing/intent";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return receivePairingIntent(path);
}
