import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { renderTokensCss, renderTokensJson } from "./render.ts";
import { color, type ColorName, type ColorToken } from "./tokens.ts";

describe("generated token files", () => {
  test("tokens.css matches tokens.ts", async () => {
    await expect(renderTokensCss()).toMatchFileSnapshot("./tokens.css");
  });

  test("tokens.json matches tokens.ts", async () => {
    await expect(renderTokensJson()).toMatchFileSnapshot("./tokens.json");
  });

  test("every iOS asset a token names exists with the same light and dark values", () => {
    const assets = join(import.meta.dirname, "../../../../App/Resources/Assets.xcassets");
    for (const [name, token] of Object.entries(color)) {
      if (!("asset" in token)) continue;
      const contents = JSON.parse(readFileSync(join(assets, `${token.asset}.colorset/Contents.json`), "utf8")) as {
        colors: { appearances?: { value: string }[]; color: { components: Record<string, string> } }[];
      };
      const pick = (appearance: string[]) =>
        contents.colors.find(
          (entry) => (entry.appearances ?? []).map((a) => a.value).sort().join() === appearance.sort().join(),
        )?.color.components;
      for (const [appearance, value] of [
        [[], token.light],
        [["dark"], token.dark],
      ] as const) {
        const components = pick([...appearance]);
        expect(components, `${name} ${appearance.join() || "light"}`).toBeDefined();
        const asset = ["red", "green", "blue"].map((channel) => Math.round(Number(components![channel]) * 255));
        const ours = rgb(value);
        asset.forEach((channel, index) => expect(Math.abs(channel - ours[index]!), `${name} ${value}`).toBeLessThanOrEqual(1));
      }
    }
  });
});

/** Text and the grounds it sits on, with the WCAG ratio each pair must reach in both appearances. */
const pairs: readonly [ColorName, ColorName, number][] = [
  ["ink", "paper", 7],
  ["ink", "surface", 7],
  ["ink", "raised", 7],
  ["ink", "selection", 7],
  ["inkSecondary", "paper", 4.5],
  ["inkSecondary", "surface", 4.5],
  ["inkSecondary", "raised", 4.5],
  ["inkSecondary", "selection", 4.5],
  ["inkTertiary", "paper", 4.5],
  ["inkTertiary", "raised", 4.5],
  ["inkTertiary", "surface", 3],
  ["action", "paper", 4.5],
  ["action", "raised", 4.5],
  ["action", "surface", 4.5],
  ["onSelection", "selection", 4.5],
  ["onAction", "action", 4.5],
  ["onAction", "actionPressed", 4.5],
  ["onOutgoing", "outgoing", 7],
  ["error", "paper", 4.5],
  ["error", "raised", 4.5],
  ["error", "selection", 4.5],
  ["running", "paper", 3],
  ["paper", "ink", 7],
];

/** A colour as it shows in one appearance, with or without Increase Contrast. */
function shown(name: ColorName, appearance: "light" | "dark", contrast: boolean): string {
  const token: ColorToken = color[name];
  const raised = appearance === "light" ? token.lightContrast : token.darkContrast;
  return contrast && raised ? raised : token[appearance];
}

describe("contrast", () => {
  for (const contrast of [false, true]) {
    for (const appearance of ["light", "dark"] as const) {
      for (const [text, ground, minimum] of pairs) {
        const setting = `${appearance}${contrast ? " with Increase Contrast" : ""}`;
        test(`${text} on ${ground} in ${setting} reaches ${minimum}:1`, () => {
          const back = rgb(shown(ground, appearance, contrast));
          const fore = over(shown(text, appearance, contrast), back);
          expect(ratio(fore, back)).toBeGreaterThanOrEqual(minimum);
        });
      }
    }
  }
});

type Rgb = readonly [number, number, number];

/** `#RRGGBB` or `rgba(r, g, b, a)`; alpha is returned fourth. */
function parse(value: string): readonly [number, number, number, number] {
  const hex = /^#([0-9a-f]{6})$/iu.exec(value);
  if (hex) {
    const n = Number.parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const fn = /^rgba?\(([^)]+)\)$/u.exec(value);
  if (!fn) throw new Error(`Can't read ${value}`);
  const [r, g, b, a = 1] = fn[1]!.split(",").map(Number);
  return [r!, g!, b!, a];
}

function rgb(value: string): Rgb {
  const [r, g, b] = parse(value);
  return [r, g, b];
}

/** A colour composited over an opaque ground. */
function over(value: string, ground: Rgb): Rgb {
  const [r, g, b, a] = parse(value);
  return [r * a + ground[0] * (1 - a), g * a + ground[1] * (1 - a), b * a + ground[2] * (1 - a)];
}

function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
