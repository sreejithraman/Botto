import { useEffect, useState } from "react";

import type { BottoService } from "../../contract/service.ts";
import { type PairedPhoneWatch, watchPairedPhone } from "../../core/pairedPhone.ts";

/**
 * Whether a phone is paired, for Home's card and the bot's menu: undefined
 * until the first read (`watchPairedPhone`, shared with the menu bar item).
 */
export function usePairedPhone(service: BottoService, connected: boolean): boolean | undefined {
  const [paired, setPaired] = useState<boolean>();
  const [watch, setWatch] = useState<PairedPhoneWatch>();
  useEffect(() => {
    const next = watchPairedPhone(service, setPaired);
    setWatch(next);
    return next.stop;
  }, [service]);
  useEffect(() => (watch && connected ? watch.connected() : undefined), [watch, connected]);
  return paired;
}
