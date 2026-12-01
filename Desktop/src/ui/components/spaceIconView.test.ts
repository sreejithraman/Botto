import { describe, expect, test } from "vitest";

import { catalogGlyphOf, spaceGlyphs, spaceIconShapes } from "./SpaceIcon.tsx";
import { iconDescription } from "./SpaceIconPicker.tsx";

describe("Space icon views", () => {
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

  test("trims the description and bounds whole characters and UTF-16 units", () => {
    expect(iconDescription("   ")).toBeUndefined();
    expect(iconDescription("  a red bicycle \n")).toBe("a red bicycle");
    expect(iconDescription("x".repeat(250))).toBe("x".repeat(200));
    // Characters, not UTF-16 units: a flag counts once and is never split.
    expect(iconDescription("🇯🇵".repeat(201))).toBe("🇯🇵".repeat(200));
    const family = "👨‍👩‍👧‍👦";
    expect(iconDescription(family.repeat(100))).toBe(family.repeat(Math.floor(1000 / family.length)));
  });
});
