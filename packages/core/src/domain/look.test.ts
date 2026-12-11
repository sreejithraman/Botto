import { validateAvatar } from "open-bot-avatar";
import { expect, test } from "vitest";
import { decodeRecipe, encodeRecipe, mergeLook, migrateLook, mirrorV1, palette, prepareLook, readLook, resolveLook, rollLook, shapes, signature, smallEdge, swatch } from "./look.ts";

import { fixture as readFixture } from "../../../../scripts/shared-fixtures.ts";
const fixture = JSON.parse(readFixture("look-v2-fixtures.json")) as {
  migrate: { name: string; avatar: unknown; expect: Record<string, unknown> }[];
  resolve: { name: string; look: unknown; expect: Record<string, unknown> }[];
  mirror: { name: string; look: unknown; expect: Record<string, unknown> }[];
  smallEdge: { name: string; body: string; size: number; expect: string | null }[];
};
function validate(value: unknown) {
  const result = validateAvatar(value);
  return result.ok ? result.value : undefined;
}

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

test("every shape rolls a suited colour and avoids repeats when possible", () => {
  for (const [index, shape] of shapes.entries()) {
    const random = () => (index + 0.5) / shapes.length;
    const current = rollLook({ random });
    expect(current.shape).toBe(shape.id);
    expect(current.definition).toBe(shape.definition);
    expect(current.origin).toBe("random");
    const suited = shape.colors.map((id) => swatch(id)!.hex);
    expect(suited).toContain(current.color);
    expect(rollLook({ random, current }).shape).not.toBe(current.shape);
    const next = rollLook({ random, current, keep: { shape: true } });
    expect(next.shape).toBe(shape.id);
    expect(suited).toContain(next.color);
    if (suited.some((color) => color !== current.color)) expect(next.color).not.toBe(current.color);
  }
});

test("the ten equally likely texture choices are weighted 3:3:2:1:1", () => {
  const textures = Array.from({ length: 10 }, (_, i) => rollLook({ random: () => (i + 0.5) / 10 }).texture);
  expect(textures.sort()).toEqual(["flat", "flat", "flat", "fluffy", "fluffy", "fluffy", "glass", "glass", "neon", "sticker"]);
});

test("keep applies only to an existing look", () => {
  const keep = { shape: true, color: true, texture: true };
  const random = () => 0.75;
  expect(rollLook({ random, keep })).toEqual(rollLook({ random }));
  const current = { ...rollLook({ random }), mood: "happy", origin: "chosen" };
  expect(rollLook({ current, keep })).toEqual({ ...current, origin: "random" });
});

test("migrates the v1 workspace fixture and the avatars used by T3BotServiceTests", () => {
  const file = JSON.parse(readFixture("T3/bot-manifest.json"));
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
