/**
 * "Take Pip with you": Home's way to pair a phone, shown until one is paired
 * (W13-F3). It opens the pairing screen (W13).
 */
import { type ReactNode, useEffect, useRef, useState } from "react";

import { type BottoService, BottoServiceError } from "../../../../contract/service.ts";
import { useShell } from "../../../../ui/shell/index.ts";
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

/**
 * Whether a phone is paired: read on connecting, and true once a phone pairs.
 * Undefined until the first read. A read that fails counts as no phone, so the
 * card still offers pairing, unless a phone is already known; a read that
 * failed for a lost connection runs again on reconnecting.
 */
function usePairedPhone(service: BottoService, connected: boolean): boolean | undefined {
  const [paired, setPaired] = useState<boolean>();
  // Phones paired so far: a read that began before one did is out of date.
  const pairings = useRef(0);
  useEffect(
    () =>
      service.subscribe((event) => {
        if (event.type !== "phonePaired") return;
        pairings.current += 1;
        setPaired(true);
      }),
    [service],
  );
  useEffect(() => {
    if (!connected) return;
    let current = true;
    const before = pairings.current;
    service.hasPairedPhone().then(
      (value) => {
        if (current && pairings.current === before) setPaired(value);
      },
      (error: unknown) => {
        if (!current || pairings.current !== before || BottoServiceError.is(error, "disconnected")) return;
        setPaired((was) => was ?? false);
      },
    );
    return () => {
      current = false;
    };
  }, [service, connected]);
  return paired;
}
