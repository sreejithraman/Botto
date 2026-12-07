import type { BottoService, ModelOption } from "@botto/core/contract";
import { useState } from "react";

/** A file for the first message, read in full when added (`pickAttachments` has checked it). */
export interface FreshAttachment {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly data: Uint8Array;
}

export interface FreshDraft {
  readonly name: string;
  readonly text: string;
  readonly model: ModelOption | undefined;
  readonly files: readonly FreshAttachment[];
  readonly pending: "pick" | "start" | undefined;
  readonly created: string | undefined;
  readonly uncertain: boolean;
  readonly connectionBlocked: boolean;
  readonly error: string | undefined;
}

export const emptyFreshDraft: FreshDraft = {
  name: "", text: "", model: undefined, files: [], pending: undefined,
  created: undefined, uncertain: false, connectionBlocked: false, error: undefined,
};

interface FreshDraftLock {
  operation?: { kind: "pick" } | { kind: "start"; navigationVersion: number };
}

// Keep the draft and its operation lock above the native tab slots. Those slots
// can remount as pins change, even while the user's first message is in flight.
export function useFreshDraft(service: BottoService, scope: string) {
  function makeState() {
    const lock: FreshDraftLock = {};
    return { service, scope, lock, draft: emptyFreshDraft };
  }
  const [state, setState] = useState(makeState);
  if (state.scope !== scope) {
    setState(makeState());
  } else if (state.service !== service) {
    // Local input belongs to the saved setup. The old transport's pending
    // callbacks may settle, but they can't edit this setup's new composer.
    setState({ ...makeState(), draft: { ...state.draft, pending: undefined } });
  }

  /** A patch, or one made from the draft as it is now, as when an await may have let it change. */
  function update(patch: Partial<FreshDraft> | ((draft: FreshDraft) => Partial<FreshDraft>)) {
    setState((current) => current.lock === state.lock
      ? { ...current, draft: { ...current.draft, ...(typeof patch === "function" ? patch(current.draft) : patch) } }
      : current);
  }

  return { draft: state.draft, lock: state.lock, update, reset: () => setState(makeState()) };
}
