import { useEffect, useState, useSyncExternalStore } from "react";

import type { MaterialName } from "./catalog.ts";

/**
 * When a face gets its fluffy or glass texture. The engine shares one WebGL2
 * context per material, but repaints every animating textured face each frame,
 * so small faces (list rows) and faces past the cap draw flat instead.
 */
export const texturePolicy = {
  /** Smallest face, in CSS pixels, that draws a texture. */
  minSize: 44,
  /** Most animating textured faces at once; later ones draw flat until one leaves. Still faces paint once and don't count. */
  maxLive: 12,
};

/** Animating textured faces, in the order they asked. */
const claims: object[] = [];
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

/** The finish a face draws: its own, or flat when the policy says so. */
export function useTexture(material: MaterialName, size: number, animated: boolean): MaterialName {
  const [token] = useState(() => ({}));
  const wants = material !== "flat" && size >= texturePolicy.minSize;
  const competes = wants && animated;
  useEffect(() => {
    if (!competes) return;
    claims.push(token);
    changed();
    return () => {
      claims.splice(claims.indexOf(token), 1);
      changed();
    };
  }, [competes, token]);
  useSyncExternalStore(subscribe, () => version);
  if (!wants) return "flat";
  if (!animated) return material;
  const index = claims.indexOf(token);
  // Before its claim lands, a face predicts its place, so it doesn't flash flat first.
  return (index >= 0 ? index : claims.length) < texturePolicy.maxLive ? material : "flat";
}
