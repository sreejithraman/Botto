import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateAvatar } from "open-bot-avatar";
import { expect, test } from "vitest";
import { catalogShape, decodeRecipe, encodeRecipe, mergeLook, migrateLook, mirrorV1, palette, prepareLook, readLook, resolveLook, rollLook, signature, smallEdge, swatch } from "./look.ts";

const root = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path));
const fixture = JSON.parse(read("Tests/BottoCoreTests/Fixtures/look-v2-fixtures.json").toString()) as {
  catalogSha256: string;
  migrate: { name: string; avatar: unknown; expect: Record<string, unknown> }[];
  resolve: { name: string; look: unknown; expect: Record<string, unknown> }[];
  mirror: { name: string; look: unknown; expect: Record<string, unknown> }[];
  smallEdge: { name: string; body: string; size: number; expect: string | null }[];
};
function validate(value: unknown) {
  const result = validateAvatar(value);
  return result.ok ? result.value : undefined;
}

test("the Desktop catalog matches BottoCore and its fixture digest", () => {
  const catalog = read("Desktop/src/core/avatarCatalog.json");
  expect(catalog.equals(read("Sources/BottoCore/Resources/BottoAvatarCatalog.json"))).toBe(true);
  expect(createHash("sha256").update(catalog).digest("hex")).toBe(fixture.catalogSha256);
});

test.each(fixture.migrate)("migrate $name", (row) => {
  const look = migrateLook(row.avatar, validate);
  if (row.expect["random"]) expect(look).toBeUndefined();
  else expect({ ...look, definitionId: look?.definition?.id }).toMatchObject(row.expect);
});

test.each(fixture.resolve)("resolve $name", (row) => {
  const look = readLook(row.look);
  const { definition, ...parts } = resolveLook(look, { validate });
  const { preserveKeys, ...expected } = row.expect;
  expect({ ...parts, definitionId: definition.id }).toEqual(expected);
  if (Array.isArray(preserveKeys)) {
    const raw = row.look as Record<string, unknown>;
    const merged = mergeLook({ look: raw }, look!, mirrorV1(look!, definition));
    for (const key of preserveKeys) expect(merged.look[key]).toEqual(raw[key]);
  }
});

test.each(fixture.mirror)("$name", (row) => {
  const look = readLook(row.look)!;
  const mirror = mirrorV1(look, resolveLook(look, { validate }).definition);
  const { recipeDecodesTo, keepOtherAvatarKeys, ...fields } = row.expect;
  expect(decodeRecipe(mirror.shape)?.id).toBe(recipeDecodesTo);
  expect(mirror).toMatchObject(fields);
  if (keepOtherAvatarKeys) expect(mergeLook({ avatar: { expression: "happy" } }, look, mirror).avatar)
    .toEqual({ expression: "happy", ...mirror });
});

test.each(fixture.smallEdge)("small edge: $name", (row) => {
  expect(smallEdge(row.body, row.size) ?? null).toBe(row.expect);
});

test("White and Lemon keep an edge at every list, message and toolbar size, and no other colour gets one", () => {
  for (const size of [22, 26, 28, 30, 34, 40, 48]) {
    const edged = palette.filter((colour) => smallEdge(colour.hex, size)).map((colour) => colour.id);
    expect(edged, `${size}px`).toEqual(["white", "lemon"]);
  }
});

function seededRandom() {
  let state = 42;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

test("10,000 seeded rolls choose another suited shape and colour with the catalog texture weights", () => {
  const random = seededRandom();
  let current = rollLook({ random });
  const counts = new Map<string, number>();
  for (let i = 0; i < 10_000; i++) {
    const next = rollLook({ current, random });
    const entry = catalogShape(next.shape)!;
    const suited = entry.colors.map((id) => swatch(id)!.hex);
    expect(next.shape).not.toBe(current.shape);
    expect(next.definition).toBe(entry.definition);
    expect(suited).toContain(next.color);
    if (suited.some((color) => color !== current.color)) expect(next.color).not.toBe(current.color);
    expect(next.origin).toBe("random");
    counts.set(next.texture!, 1 + (counts.get(next.texture!) ?? 0));
    current = next;
  }
  const shares = { flat: .3, fluffy: .3, glass: .2, sticker: .1, neon: .1 };
  expect([...counts.keys()].sort()).toEqual(Object.keys(shares).sort());
  for (const [texture, share] of Object.entries(shares)) {
    expect(Math.abs(counts.get(texture)! / 10_000 - share)).toBeLessThanOrEqual(.02);
  }
});

test("keep applies only to an existing look", () => {
  const keep = { shape: true, color: true, texture: true };
  const random = seededRandom(), regular = seededRandom();
  for (let i = 0; i < 32; i++) {
    expect(rollLook({ random, keep })).toEqual(rollLook({ random: regular }));
  }
  const current = { ...rollLook(), mood: "happy", origin: "chosen" };
  expect(rollLook({ current, keep })).toEqual({ ...current, origin: "random" });
});

test("migrates the v1 workspace fixture and the avatars used by T3BotServiceTests", () => {
  const file = JSON.parse(read("Tests/BottoCoreTests/Fixtures/T3/bot-manifest.json").toString());
  expect(migrateLook(file.avatar, validate)).toMatchObject({ shape: "jelly", color: "#ff8800", mood: "happy" });
  expect(migrateLook({ shape: encodeRecipe(signature.definition), custom: true }, validate))
    .toMatchObject({ shape: "bot", definition: signature.definition });
  expect(migrateLook({ shape: "blobatar:seed:round", custom: true }, validate)).toBeUndefined();
  expect(migrateLook({ shape: "squircle", custom: false }, validate)).toBeUndefined();
});

test.each([
  ["#aBcD", "#aabbcc"], [" #AbC123\n", "#abc123"], ["#12345678", "#123456"],
  ["rgba(100%,0%,50%,25%)", "#ff0080"], ["rgb(100% 128 0%/.2)", "#ff8000"],
  ["rgb(1e2 +2.55e2 0)", "#64ff00"], ["hsl(-90 100% 50%)", "#8000ff"],
  ["hsl(.5turn 100% 50%)", "#00ffff"], ["hsl(200grad 100% 50%)", "#00ffff"],
  ["hsla(3.141592653589793rad,100%,50%,1)", "#00ffff"], ["hsl(210deg 50% 40%)", "#336699"],
  ["rgb(75.072 220.728 220.728)", "#14b3a5"], ["transparent", "#000000"],
  ["rgb(1,2%,3)", signature.color], ["rgb(1 2 3 // 1)", signature.color], ["hsl(1e999 1% 1%)", signature.color],
  ["rgb(1\u00a02 3)", signature.color], [" ".repeat(509) + "#abc", signature.color],
])("legacy colour %s", (source, color) => {
  expect(migrateLook({ shape: "squircle", custom: true, color: source })?.color).toBe(color);
});

test("recipes round-trip Swift bytes and reject malformed or oversized definitions", () => {
  const row = fixture.migrate.find(({ name }) => name === "Swift-encoded botto-path recipe")!;
  const { shape } = row.avatar as { shape: string };
  expect(encodeRecipe(decodeRecipe(shape)!)).toBe(shape);
  const raw = (value: unknown) => "botto-path:1:" + Buffer.from(JSON.stringify(value)).toString("base64url");
  const valid = signature.definition;
  for (const definition of [
    { ...valid, version: 2 }, { ...valid, name: "é".repeat(4100) }, { ...valid, body: { path: "é".repeat(3001) } },
    { ...valid, body: { ...valid.body, extra: 1 } }, { ...valid, eyes: { ...valid.eyes, extra: 1 } },
    { ...valid, eyes: { ...valid.eyes, x: null } }, { ...valid, extra: 1 },
  ]) expect(decodeRecipe(raw(definition))).toBeUndefined();
  expect(decodeRecipe(shape + "=")).toBeUndefined();
  expect(decodeRecipe("botto-path:1:" + "A".repeat(11_000))).toBeUndefined();
});

test("the placeholder and structurally checked custom look draw without an engine", () => {
  expect(resolveLook(undefined)).toEqual({ definition: signature.definition, color: "#7a7a7a", texture: "flat", mood: "neutral" });
  const definition = { ...signature.definition, body: { path: "bad" } };
  const look = { v: 2, shape: "custom", definition, texture: "neon" };
  expect(resolveLook(look).definition).toEqual(definition);
  expect(resolveLook(look, { validate, available: ["flat"] })).toMatchObject({ definition: signature.definition, texture: "flat" });
});

test("encoding uses Swift's number spellings and byte limits", () => {
  const source = { ...signature.definition, name: "A/B", eyes: { x: -0, y: 1e-5, spacing: 18, scale: 1 } };
  const json = Buffer.from(encodeRecipe(source).slice("botto-path:1:".length), "base64url").toString();
  expect(json).toContain('"eyes":{"scale":1,"spacing":18,"x":-0,"y":1e-05}');
  expect(json).toContain('"name":"A/B"');
  expect(() => encodeRecipe({ ...source, name: "é".repeat(4100) })).toThrow();
});

test("preparing a look checks custom geometry and keeps the stored texture across versions", () => {
  const look = { ...rollLook(), v: 3, shape: "custom", color: "#ABCDEF", texture: "future" };
  expect(prepareLook(look, undefined, validate)).toBeUndefined();
  expect(prepareLook(look, look, () => undefined)).toBeUndefined();
  expect(prepareLook(look, look, validate)?.look).toMatchObject({ color: "#abcdef", texture: "future", v: 3 });
});
