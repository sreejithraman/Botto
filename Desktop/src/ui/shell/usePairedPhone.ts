import { useEffect, useState } from "react";

import type { BottoService } from "../../contract/service.ts";
import { type PairedPhoneWatch, watchPairedPhone } from "../../core/pairedPhone.ts";

/**
 * Whether a phone is paired, for Home's card and the bot's menu: undefined
 * until the first read (`watchPairedPhone`, shared with the menu bar item).
 * Each watch, its reads and what it heard belong to one service: after a
 * switch, nothing from the last one shows or reads again.
 */
export function usePairedPhone(service: BottoService, connected: boolean): boolean | undefined {
  const [heard, setHeard] = useState<{ service: BottoService; paired: boolean }>();
  const [watching, setWatching] = useState<{ service: BottoService; watch: PairedPhoneWatch }>();
  useEffect(() => {
    const watch = watchPairedPhone(service, (paired) => setHeard({ service, paired }));
    setWatching({ service, watch });
    return watch.stop;
  }, [service]);
  const watch = watching?.service === service ? watching.watch : undefined;
  useEffect(() => (watch && connected ? watch.connected() : undefined), [watch, connected]);
  return heard?.service === service ? heard.paired : undefined;
}
