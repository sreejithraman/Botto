import type { Unconfirmed } from "@botto/core/presentation";

/**
 * Kept per Space for as long as the window is open, so leaving a Space loses
 * neither. A store, so a send that settles after its room has gone still
 * reaches the room that shows the Space now.
 */
const drafts = new Map<string, string>();
const unconfirmed = new Map<string, Unconfirmed>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

export const kept = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  draft: (spaceId: string): string => drafts.get(spaceId) ?? "",
  setDraft: (spaceId: string, text: string): void => {
    if (text) drafts.set(spaceId, text);
    else drafts.delete(spaceId);
    changed();
  },
  unconfirmed: (spaceId: string): Unconfirmed | undefined => unconfirmed.get(spaceId),
  setUnconfirmed: (spaceId: string, value: Unconfirmed | undefined): void => {
    if (value) unconfirmed.set(spaceId, value);
    else unconfirmed.delete(spaceId);
    changed();
  },
};
