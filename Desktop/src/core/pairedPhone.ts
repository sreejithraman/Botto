import { type BottoService, BottoServiceError } from "../contract/service.ts";

export interface PairedPhoneWatch {
  /** Reads again now that the service is connected. Call the result when the connection ends. */
  connected(): () => void;
  /** Stops listening. */
  stop(): void;
}

/**
 * Whether a phone is paired (W31), for Home's card and the menu bar item: read
 * on connecting, and true once a phone pairs. `onChange` hears nothing until
 * the first read. A read that fails counts as no phone, so pairing is still
 * offered, unless a phone is already known; a read that failed for a lost
 * connection runs again on reconnecting.
 */
export function watchPairedPhone(service: BottoService, onChange: (paired: boolean) => void): PairedPhoneWatch {
  let paired: boolean | undefined;
  // Phones paired so far: a read that began before one did is out of date.
  let pairings = 0;
  const set = (value: boolean) => {
    paired = value;
    onChange(value);
  };
  const stop = service.subscribe((event) => {
    if (event.type !== "phonePaired") return;
    pairings += 1;
    set(true);
  });
  return {
    connected() {
      let current = true;
      const before = pairings;
      service.hasPairedPhone().then(
        (value) => {
          if (current && pairings === before) set(value);
        },
        (error: unknown) => {
          if (!current || pairings !== before || BottoServiceError.is(error, "disconnected")) return;
          set(paired ?? false);
        },
      );
      return () => {
        current = false;
      };
    },
    stop,
  };
}
