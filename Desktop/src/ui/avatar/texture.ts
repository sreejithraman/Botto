import { type RefObject, useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";

import type { MaterialName } from "./catalog.ts";

/**
 * When a face gets its fluffy or glass material (Sticker and Neon cost
 * nothing extra, so they always draw). The engine shares one WebGL2
 * context per material, but repaints every animating textured face each frame,
 * so small faces (list rows) and faces past the cap draw flat instead.
 */
export const texturePolicy = {
  /** Smallest face, in CSS pixels, that draws a texture. */
  minSize: 44,
  /**
   * Most animating textured faces at once; later ones draw flat until one
   * leaves. Still faces, and faces held still by Reduce Motion, paint once and
   * don't count. A face that scrolls offscreen gives up its place, so faces
   * the person can see win; it asks again, at the back, when it returns.
   */
  maxLive: 12,
};

/** Animating textured faces, in the order they asked. */
const claims: object[] = [];
/**
 * Faces rendered but not yet committed, in render order, with when they first
 * rendered; their layout effects claim in the same order. A render React
 * spreads over several tasks keeps its place here until it commits. A render
 * that never commits leaves an entry that ages out; until then it only makes a
 * face's first frame flat, since a committed face re-renders from its claim.
 * The lifetime is far longer than any one render pass, because ageing out a
 * pass still in progress could hand its places out twice.
 */
const pending = new Map<object, number>();
const pendingLifetimeMs = 60_000;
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
  const now = performance.now();
  for (const [other, at] of pending) if (now - at > pendingLifetimeMs) pending.delete(other);
  if (!pending.has(token)) pending.set(token, now);
  return claims.length + [...pending.keys()].indexOf(token);
}

/**
 * Whether `host` is on screen, watched only while `watch` holds. Until it's
 * measured, and where it can't be, it counts as shown.
 */
function useOnScreen(host: RefObject<Element | null> | undefined, watch: boolean): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const element = host?.current;
    if (!watch || !element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const last = entries.at(-1);
      if (last) setShown(last.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [host, watch]);
  return shown;
}

/** The finish a face draws: its own, or flat when the policy says so. `host` lets an offscreen face give way. */
export function useTexture(
  material: MaterialName,
  size: number,
  animated: boolean,
  host?: RefObject<Element | null>,
): MaterialName {
  const [token] = useState(() => ({}));
  const wants = material !== "flat" && size >= texturePolicy.minSize;
  const onScreen = useOnScreen(host, wants && animated);
  const competes = wants && animated && onScreen;
  // Claim before paint, so no face shows a texture it doesn't keep.
  useLayoutEffect(() => {
    if (!competes) return;
    pending.delete(token);
    claims.push(token);
    changed();
    return () => {
      claims.splice(claims.indexOf(token), 1);
      changed();
    };
  }, [competes, token]);
  useSyncExternalStore(competes ? subscribe : ignore, competes ? () => version : () => 0);
  if (!wants) return "flat";
  if (!animated) return material;
  // Out of view, a face holds no place, so it draws flat until it's back.
  if (!onScreen) return "flat";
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

const pixelRatioListeners = new Set<() => void>();
const currentPixelRatio = () => window.devicePixelRatio || 1;
let pixelRatioQuery: MediaQueryList | undefined;

function watchPixelRatio(): void {
  pixelRatioQuery?.removeEventListener("change", pixelRatioChanged);
  pixelRatioQuery = matchMedia(`(resolution: ${currentPixelRatio()}dppx)`);
  pixelRatioQuery.addEventListener("change", pixelRatioChanged);
}

function pixelRatioChanged(): void {
  watchPixelRatio();
  for (const listener of pixelRatioListeners) listener();
}

function subscribePixelRatio(listener: () => void): () => void {
  pixelRatioListeners.add(listener);
  if (pixelRatioListeners.size === 1) watchPixelRatio();
  return () => {
    pixelRatioListeners.delete(listener);
    if (pixelRatioListeners.size === 0) {
      pixelRatioQuery?.removeEventListener("change", pixelRatioChanged);
      pixelRatioQuery = undefined;
    }
  };
}

/** The window's device pixels per CSS pixel, live across display changes. */
export function usePixelRatio(): number {
  return useSyncExternalStore(subscribePixelRatio, currentPixelRatio);
}
