import { fixture } from "../../../../scripts/shared-fixtures.ts";
import { describe, expect, test, vi } from "vitest";
import {
  catalogGlyphOf, decodeSpaceIcon, derivedTileColor, normalizeSpaceIconDescription, sanitizeSpaceIconSVG,
  spaceGlyphs, spaceIconFillsWhenSelected, spaceIconPrompt, spaceInitial, tileColorMatching,
} from "./spaceIcon.ts";
import glyphs from "../../../../Sources/BottoCore/Resources/SpaceGlyphs.json";

interface Example { name: string; svg: string }
const fixtures = JSON.parse(fixture("SpaceIcons/sanitizer.json")) as { accepted: Example[]; rejected: Example[] };

describe("Space icon SVG", () => {
  test.each(fixtures.accepted)("accepts $name and can safely read its own output", ({ svg }) => {
    const clean = sanitizeSpaceIconSVG(svg);
    expect(clean).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24"/);
    expect(sanitizeSpaceIconSVG(clean)).toBe(clean);
  });

  test.each(fixtures.rejected)("rejects $name", ({ svg }) => {
    expect(sanitizeSpaceIconSVG(svg)).toBeUndefined();
  });

  test("accepts the whole shared glyph grid", () => {
    expect(glyphs).toHaveLength(80);
    for (const glyph of glyphs) expect(sanitizeSpaceIconSVG(glyph.svg), glyph.id).toBeDefined();
    expect(spaceGlyphs.map(({ id }) => id)).toEqual(glyphs.map(({ id }) => id));
  });

  test("reads a complete record when a concurrent host write leaves trailing bytes", () => {
    const icon = { svg: fixtures.accepted[0]?.svg, color: "#386947", origin: "chosen" };
    expect(decodeSpaceIcon(JSON.stringify(icon) + "\ntrailing bytes")).toMatchObject({ color: icon.color, origin: icon.origin });
  });

  test("reads a null prompt as absent, like BottoCore", () => {
    const icon = { svg: fixtures.accepted[0]?.svg, color: "#386947", origin: "chosen", prompt: null };
    const read = decodeSpaceIcon(JSON.stringify(icon));
    expect(read).toMatchObject({ color: icon.color, origin: icon.origin });
    expect(read).not.toHaveProperty("prompt");
  });

  test("reads a formatted first-letter choice and ignores bytes after its first line", () => {
    expect(decodeSpaceIcon('  {"letter": true}\r\ntrailing bytes')).toBeNull();
    expect(decodeSpaceIcon('{"letter":false}')).toBeUndefined();
    expect(decodeSpaceIcon('{"letter":true,"svg":"extra"}')).toBeUndefined();
  });
});

describe("Space icon choices", () => {
  test("fills a drawing when selected and keeps a catalog glyph outlined", () => {
    const house = glyphs.find(({ id }) => id === "house")!;
    expect(catalogGlyphOf(house.svg)?.id).toBe("house");
    expect(spaceIconFillsWhenSelected(house.svg)).toBe(false);
    expect(spaceIconFillsWhenSelected('<svg><circle cx="12" cy="12" r="5"/></svg>')).toBe(true);
    expect(spaceIconFillsWhenSelected("<svg><script/></svg>")).toBe(false);
  });

  const england = "🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
  test.each([
    ["  lisbon", "L"], ["", "?"], ["🇵🇹 Lisbon", "🇵🇹"], ["👩🏽‍💻 Code", "👩🏽‍💻"], ["e\u0301té", "E\u0301"],
    ["\u1100\u1161\u11A8 Hangul", "\u1100\u1161\u11A8"], [`${england} London`, england],
  ])("keeps the complete initial of %j with or without Intl.Segmenter", (title, expected) => {
    expect(spaceInitial(title)).toBe(expected);
    vi.stubGlobal("Intl", Object.create(Intl, { Segmenter: { value: undefined } }));
    try {
      expect(spaceInitial(title)).toBe(expected);
    } finally {
      vi.unstubAllGlobals();
    }
  });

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

  test("matches a saved tile colour regardless of case", () => {
    expect(tileColorMatching("#c4553a")?.id).toBe("clay");
    expect(tileColorMatching("#000001")).toBeUndefined();
    expect(tileColorMatching(undefined)).toBeUndefined();
  });

  test("trims the description before applying its length limit", () => {
    expect(normalizeSpaceIconDescription("  ")).toBeUndefined();
    const limit = "x".repeat(1000);
    expect(normalizeSpaceIconDescription(" " + limit)).toBe(limit);
    expect(() => normalizeSpaceIconDescription(limit + "x")).toThrowError(expect.objectContaining({ code: "invalid" }));
  });

  test("the one-off drawing request decodes only a single SVG string", () => {
    const { output } = spaceIconPrompt("Lisbon");
    expect(output.decode({ svg: "drawing" })).toBe("drawing");
    expect(output.decode({ svg: "drawing", extra: true })).toBeUndefined();
    expect(output.decode({ svg: 1 })).toBeUndefined();
  });
});
