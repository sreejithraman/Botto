import { useLayoutEffect, useState, useSyncExternalStore } from "react";

import type { MaterialName } from "./catalog.ts";

/**
 * When a face gets its fluffy or glass texture. The engine shares one WebGL2
 * context per material, but repaints every animating textured face each frame,
 * so small faces (list rows) and faces past the cap draw flat instead.
 */
export const texturePolicy = {
  /** Smallest face, in CSS pixels, that draws a texture. */
  minSize: 44,
  /**
   * Most animating textured faces at once; later ones draw flat until one
   * leaves. Still faces, and faces held still by Reduce Motion, paint once and
   * don't count. Offscreen faces keep their place.
   */
  maxLive: 12,
};

/** Animating textured faces, in the order they asked. */
const claims: object[] = [];
/** Faces rendered in this task that haven't claimed yet, in render order; their layout effects claim in the same order. */
const pending: object[] = [];
const listeners = new Set<() => void>();
let version = 0;

function changed(): void {
  version++;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const ignore = () => () => {};

/** A face's place in line. Faces mounting together each count the ones rendered before them. */
function place(token: object): number {
  const claimed = claims.indexOf(token);
  if (claimed >= 0) return claimed;
  if (!pending.includes(token)) {
    if (pending.length === 0) queueMicrotask(() => (pending.length = 0));
    pending.push(token);
  }
  return claims.length + pending.filter((other) => !claims.includes(other)).indexOf(token);
}

/** The finish a face draws: its own, or flat when the policy says so. */
export function useTexture(material: MaterialName, size: number, animated: boolean): MaterialName {
  const [token] = useState(() => ({}));
  const wants = material !== "flat" && size >= texturePolicy.minSize;
  const competes = wants && animated;
  // Claim before paint, so no face shows a texture it doesn't keep.
  useLayoutEffect(() => {
    if (!competes) return;
    claims.push(token);
    changed();
    return () => {
      claims.splice(claims.indexOf(token), 1);
      changed();
    };
  }, [competes, token]);
  useSyncExternalStore(competes ? subscribe : ignore, () => version);
  if (!wants) return "flat";
  if (!animated) return material;
  return place(token) < texturePolicy.maxLive ? material : "flat";
}

const reduceQuery = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(listener: () => void): () => void {
  const query = matchMedia(reduceQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** The person's Reduce Motion setting, live. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, () => matchMedia(reduceQuery).matches);
}
