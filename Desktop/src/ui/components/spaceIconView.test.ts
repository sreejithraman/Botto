import { describe, expect, test } from "vitest";

import { derivedTileColor } from "../../core/spaceIcon.ts";
import { catalogGlyphOf, spaceGlyphs, spaceIconShapes } from "./SpaceIcon.tsx";

describe("Space icon views", () => {
  // Expected values come from BottoCore's `SpaceTileColor.derived`: UTF-16 units, seed 7, ×31, wrapping at 32 bits.
  test.each([
    ["thread-lisbon", "rose"],
    ["thread-garden", "amber"],
    ["thread-taxes", "slate"],
    ["", "rose"],
    ["Ω-space", "sage"],
    ["😀x", "plum"],
  ])("derives %j's tile colour as every client does", (id, colour) => {
    expect(derivedTileColor(id).id).toBe(colour);
  });

  test("offers the whole shared glyph grid", () => {
    expect(spaceGlyphs).toHaveLength(80);
    expect(spaceGlyphs.every((glyph) => spaceIconShapes(glyph.svg)?.length)).toBe(true);
  });

  test("reads shapes only from sanitized SVG, with a group's paint carried to its shapes", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 4h18v16H3z"/><g fill="none"><circle cx="9" cy="12" r="1"/></g><circle cx="15" cy="12" r="1" fill="currentColor" stroke="none"/></svg>';
    expect(spaceIconShapes(svg)).toEqual([
      { name: "path", attributes: { d: "M3 4h18v16H3z" } },
      { name: "circle", attributes: { fill: "none", cx: "9", cy: "12", r: "1" } },
      { name: "circle", attributes: { cx: "15", cy: "12", r: "1", fill: "currentColor", stroke: "none" } },
    ]);
    expect(spaceIconShapes('<svg viewBox="0 0 24 24"><script>alert(1)</script><path d="M1 1"/></svg>')).toBeUndefined();
    expect(spaceIconShapes('<svg viewBox="0 0 24 24"><path d="M1 1" onload="x()"/></svg>')).toBeUndefined();
    expect(spaceIconShapes('<svg viewBox="0 0 24 24"><image href="https://example.com/x.png"/></svg>')).toBeUndefined();
  });

  test("recognises a catalog glyph after the sanitizer rewrites it", () => {
    const house = spaceGlyphs[0]!;
    const spaced = house.svg.replace("<svg ", "<svg  ").replace("/>", " />");
    expect(catalogGlyphOf(spaced)?.id).toBe("house");
    expect(catalogGlyphOf('<svg viewBox="0 0 24 24"><path d="M3 3h18"/></svg>')).toBeUndefined();
  });
});
