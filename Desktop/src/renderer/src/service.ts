import { useEffect, useState } from "react";

import type { ServiceSnapshot } from "@botto/core/contract";
import { emptySnapshot, watchSnapshot } from "@botto/core/contract";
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
  useEffect(() => watchSnapshot(
    service,
    (snapshot) => setState({ snapshot, loaded: true }),
    (error) => setState({ snapshot: emptySnapshot, loaded: false, error: error instanceof Error ? error.message : String(error) }),
  ), []);
  return state;
}
