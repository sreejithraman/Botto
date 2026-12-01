/**
 * "Take Pip with you": Home's way to pair a phone, shown until one is paired
 * (W13-F3). It opens the pairing screen (W13).
 */
import type { ReactNode } from "react";

import { usePairedPhone, useShell } from "../../../../ui/shell/index.ts";
import { pairPlace } from "../pairing/PairingScreen.tsx";

export function TakeAlong(): ReactNode {
  const { service, snapshot, go, botName } = useShell();
  const paired = usePairedPhone(service, snapshot.connection.state === "connected");
  // Hidden until the read says no phone is paired, so a paired phone's card never flashes.
  if (paired !== false) return null;
  return (
    <button type="button" className="home__take" onClick={() => go(pairPlace)}>
      <span className="home__take-phone" aria-hidden="true">
        <i />
      </span>
      <span className="home__take-text">
        <b>Take {botName} with you</b>
        <span>Pair your iPhone in a few seconds.</span>
      </span>
    </button>
  );
}
