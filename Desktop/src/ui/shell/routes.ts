/**
 * The shell's routes. A screen registers one `ScreenRoute` (in
 * src/renderer/src/routes.tsx) and the shell matches paths, renders it, titles
 * the window and keeps back and forward. Paths live in the URL hash, so
 * history works in a window that loads one page.
 */
import type { ReactNode } from "react";

import type { ServiceSnapshot } from "../../contract/model.ts";

export type RouteParams = Readonly<Record<string, string>>;

/** Where the shell is: a registered route and its parameters. */
export interface Place {
  readonly route: string;
  readonly params: RouteParams;
}

export const home: Place = { route: "home", params: {} };

export function spacePlace(spaceId: string): Place {
  return { route: "space", params: { spaceId } };
}

export interface ScreenRoute {
  /** Unique, such as `home`, `space` or `bot`. */
  readonly id: string;
  /** `/`, `/space/:spaceId`. Each `:name` segment becomes a parameter. */
  readonly path: string;
  /**
   * What the route is to the shell. `home` is the hub, `space` is one Space's
   * room (the switcher's current Space), `page` is any other full page.
   */
  readonly kind: "home" | "space" | "page";
  /**
   * Shows even while a window-wide state covers every other place, such as an
   * engine that couldn't start or no bot yet, because the route needs neither.
   * Settings is one: it holds the fix for an engine that won't start.
   */
  readonly standsAlone?: boolean;
  /** The window's title and the toolbar's, from the route's parameters. */
  readonly title: (params: RouteParams, snapshot: ServiceSnapshot) => string;
  readonly render: (params: RouteParams) => ReactNode;
}

export interface Matched {
  readonly route: ScreenRoute;
  readonly params: RouteParams;
}

const segments = (path: string) => path.split("/").filter(Boolean);

/**
 * The registered route for a hash path such as `/space/thread-lisbon`, or
 * undefined. A literal segment beats a parameter, so `/space/new` can sit beside
 * `/space/:spaceId`.
 */
export function matchPath(routes: readonly ScreenRoute[], path: string): Matched | undefined {
  const given = segments(path);
  let best: (Matched & { readonly literals: number }) | undefined;
  for (const route of routes) {
    const pattern = segments(route.path);
    if (pattern.length !== given.length) continue;
    const params: Record<string, string> = {};
    const fits = pattern.every((part, index) => {
      const value = given[index] ?? "";
      if (part.startsWith(":")) {
        try {
          params[part.slice(1)] = decodeURIComponent(value);
        } catch {
          return false;
        }
        return value.length > 0;
      }
      return part === value;
    });
    const literals = pattern.filter((part) => !part.startsWith(":")).length;
    if (fits && (!best || literals > best.literals)) best = { route, params, literals };
  }
  return best && { route: best.route, params: best.params };
}

/** The hash path for a place. Throws for a route that isn't registered or a missing parameter. */
export function pathOf(routes: readonly ScreenRoute[], place: Place): string {
  const route = routes.find((candidate) => candidate.id === place.route);
  if (!route) throw new Error(`No route is registered as ${place.route}.`);
  const parts = segments(route.path).map((part) => {
    if (!part.startsWith(":")) return part;
    const value = place.params[part.slice(1)];
    if (!value) throw new Error(`Route ${place.route} needs ${part.slice(1)}.`);
    return encodeURIComponent(value);
  });
  return `/${parts.join("/")}`;
}

/** Checks a registry once at startup: unique ids and paths, and the home and space routes the shell needs. */
export function checkRoutes(routes: readonly ScreenRoute[]): readonly ScreenRoute[] {
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const route of routes) {
    const shape = segments(route.path)
      .map((part) => (part.startsWith(":") ? ":" : part))
      .join("/");
    if (ids.has(route.id)) throw new Error(`Two routes are registered as ${route.id}.`);
    if (paths.has(shape)) throw new Error(`Two routes match ${route.path}.`);
    ids.add(route.id);
    paths.add(shape);
  }
  const homeRoute = routes.find((route) => route.id === "home");
  const spaceRoute = routes.find((route) => route.id === "space");
  if (homeRoute?.kind !== "home") throw new Error("The shell needs a `home` route of kind home.");
  if (spaceRoute?.kind !== "space" || !spaceRoute.path.includes(":spaceId")) {
    throw new Error("The shell needs a `space` route of kind space with a :spaceId parameter.");
  }
  return routes;
}
