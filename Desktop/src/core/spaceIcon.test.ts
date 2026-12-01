import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { decodeSpaceIcon, sanitizeSpaceIconSVG } from "./spaceIcon.ts";
import glyphs from "../../../Sources/BottoCore/Resources/SpaceGlyphs.json";

interface Example { name: string; svg: string }
const fixtures = JSON.parse(readFileSync(new URL(
  "../../../Tests/BottoCoreTests/Fixtures/SpaceIcons/sanitizer.json", import.meta.url,
), "utf8")) as { accepted: Example[]; rejected: Example[] };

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
