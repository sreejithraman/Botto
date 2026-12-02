import { describe, expect, test } from "vitest";

import { checkRoutes, matchPath, pathOf, type ScreenRoute } from "./routes.ts";

const route = (id: string, path: string, kind: ScreenRoute["kind"] = "page"): ScreenRoute => ({
  id,
  path,
  kind,
  title: () => id,
  render: () => null,
});

const routes = checkRoutes([route("home", "/", "home"), route("space", "/space/:spaceId", "space"), route("bot", "/bot")]);

describe("routes", () => {
  test("match paths to routes and their parameters", () => {
    expect(matchPath(routes, "/")?.route.id).toBe("home");
    expect(matchPath(routes, "")?.route.id).toBe("home");
    expect(matchPath(routes, "/space/thread-1")).toMatchObject({ route: { id: "space" }, params: { spaceId: "thread-1" } });
    expect(matchPath(routes, "/space/a%2Fb")?.params).toEqual({ spaceId: "a/b" });
    expect(matchPath(routes, "/bot")?.route.id).toBe("bot");
    expect(matchPath(routes, "/space")).toBeUndefined();
    expect(matchPath(routes, "/space/%E0%A4%A")).toBeUndefined();
    expect(matchPath(routes, "/nowhere")).toBeUndefined();
  });

  test("prefer a literal segment over a parameter, whatever the order", () => {
    const withNew = checkRoutes([...routes, route("new-space", "/space/new")]);
    expect(matchPath(withNew, "/space/new")?.route.id).toBe("new-space");
    expect(matchPath(withNew, "/space/thread-1")?.route.id).toBe("space");
  });

  test("build paths that match back", () => {
    for (const place of [
      { route: "home", params: {} },
      { route: "space", params: { spaceId: "a/b c" } },
      { route: "bot", params: {} },
    ]) {
      const matched = matchPath(routes, pathOf(routes, place));
      expect({ route: matched?.route.id, params: matched?.params }).toEqual(place);
    }
    expect(() => pathOf(routes, { route: "space", params: {} })).toThrow(/spaceId/u);
    expect(() => pathOf(routes, { route: "phone", params: {} })).toThrow(/phone/u);
  });

  test("refuse a registry without home and space, or with clashes", () => {
    expect(() => checkRoutes([route("space", "/space/:spaceId", "space")])).toThrow(/home/u);
    expect(() => checkRoutes([route("home", "/", "home")])).toThrow(/space/u);
    expect(() => checkRoutes([...routes, route("bot", "/robot")])).toThrow(/two routes/iu);
    expect(() => checkRoutes([...routes, route("room", "/space/:id")])).toThrow(/two routes/iu);
  });
});
