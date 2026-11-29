import { useEffect, useState } from "react";

import type { ServiceSnapshot } from "../../contract/model.ts";
import { applyEvent, emptySnapshot } from "../../contract/snapshot.ts";
import { createServiceClient } from "../../contract/transport.ts";

/** The `BottoService` the main process hosts, reached over the preload bridge. */
export const service = createServiceClient(window.botto);

/** The service state for this window, kept current by live events. */
export function useServiceSnapshot(): {
  readonly snapshot: ServiceSnapshot;
  readonly loaded: boolean;
  readonly error?: string;
} {
  const [state, setState] = useState<{ snapshot: ServiceSnapshot; loaded: boolean; error?: string }>({
    snapshot: emptySnapshot,
    loaded: false,
  });
  useEffect(() => {
    let pending: Parameters<typeof applyEvent>[1][] | undefined = [];
    const unsubscribe = service.subscribe((event) => {
      if (pending) pending.push(event);
      else setState((current) => ({ snapshot: applyEvent(current.snapshot, event), loaded: true }));
    });
    // Events that arrive while the snapshot loads apply on top of it, in order.
    service.snapshot().then(
      (snapshot) => {
        const queued = pending ?? [];
        pending = undefined;
        setState({ snapshot: queued.reduce(applyEvent, snapshot), loaded: true });
      },
      (error: unknown) => {
        // Without a snapshot there is nothing to apply events to; stop collecting them.
        pending = undefined;
        unsubscribe();
        setState((current) => ({ ...current, error: error instanceof Error ? error.message : String(error) }));
      },
    );
    return unsubscribe;
  }, []);
  return state;
}
