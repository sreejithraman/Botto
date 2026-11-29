import { DEFAULT_COLOR, examples, validateAvatar } from "open-bot-avatar";
import { describe, expect, it } from "vitest";

import { catalog, catalogLook, resolveLook } from "./catalog.ts";
import data from "./catalog.json";

describe("the placeholder catalog", () => {
  it("holds the engine's examples and the pinned gallery, each valid and with its gallery color", () => {
    expect(catalog.map((look) => look.id)).toEqual([
      ...examples.map((example) => example.id),
      ...["book", "brain", "bull", "bunny", "camera", "cat", "cloud", "egg", "ghost", "magnifier"],
      ...["paint-brush", "palette", "rocket", "shield", "star", "witch-hat"],
    ]);
    for (const look of data.looks) {
      expect(validateAvatar(look.definition).ok, look.id).toBe(true);
      expect(look.color).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(catalogLook("cat")?.color).toBe("#f8a01c");
  });
});

describe("resolveLook", () => {
  const ghost = catalogLook("ghost")!;

  it("draws a catalog look in its own color and flat by default", () => {
    expect(resolveLook({ definition: "ghost" })).toEqual({ definition: ghost.definition, color: ghost.color, material: "flat" });
    expect(resolveLook({ definition: "ghost", color: "#123456", material: "glass" })).toEqual({
      definition: ghost.definition,
      color: "#123456",
      material: "glass",
    });
  });

  it("draws a finish this build doesn't know flat", () => {
    expect(resolveLook({ definition: "ghost", material: "velvet" as never }).material).toBe("flat");
  });

  it("draws a valid definition of the bot's own, in the engine's default color unless given one", () => {
    const own = { version: 1, id: "box", name: "Box", body: { path: "M20 20 H80 V80 H20 Z" }, eyes: { x: 50, y: 46, spacing: 15, scale: 1 } };
    const resolved = resolveLook({ definition: own as never });
    expect(resolved.definition.id).toBe("box");
    expect(resolved.color).toBe(DEFAULT_COLOR);
  });

  it("falls back to the first catalog look for an unknown id or a rejected definition", () => {
    const first = catalog[0]!;
    expect(resolveLook({ definition: "no-such-look" }).definition).toBe(first.definition);
    const broken = { version: 1, id: "x", name: "X", body: { path: "not a path" }, eyes: { x: 50, y: 50, spacing: 10, scale: 1 } };
    expect(resolveLook({ definition: broken as never, color: "#00ff00" })).toEqual({
      definition: first.definition,
      color: "#00ff00",
      material: "flat",
    });
  });
});
