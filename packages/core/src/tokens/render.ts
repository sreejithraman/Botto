/**
 * Turns `tokens.ts` into the CSS custom properties the renderer loads and the
 * JSON the iPhone and iPad app mirrors. `tokens.test.ts` keeps both files in step.
 */
import { color, elevation, font, layout, motion, radius, space, type, type ColorToken, typeface } from "./tokens.ts";

/** `inkSecondary` → `ink-secondary`. */
export function kebab(name: string): string {
  return name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
}

/** `0.5` → `0-5`, so a step is a valid custom property name. */
const step = (key: string) => key.replace(".", "-");

type Appearance = "light" | "dark";

function colorValue(token: ColorToken, appearance: Appearance, contrast: boolean): string {
  if (contrast) {
    const raised = appearance === "light" ? token.lightContrast : token.darkContrast;
    if (raised) return raised;
  }
  return token[appearance];
}

function appearanceBlock(appearance: Appearance, contrast = false): string[] {
  const lines = Object.entries(color)
    .filter(([, token]) => !contrast || (appearance === "light" ? token.lightContrast : token.darkContrast))
    .map(([name, token]) => `  --color-${kebab(name)}: ${colorValue(token, appearance, contrast)};`);
  if (!contrast) {
    for (const [level, token] of Object.entries(elevation)) lines.push(`  --elevation-${level}: ${token[appearance]};`);
  }
  return lines;
}

const header = "/* Generated from tokens.ts by tokens.test.ts. Edit tokens.ts, then run `npm test -- -u`. */";

export function renderTokensCss(): string {
  const fixed: string[] = [];
  for (const [name, value] of Object.entries(font)) fixed.push(`  --font-${name}: ${value};`);
  for (const [name, token] of Object.entries(type)) {
    const key = kebab(name);
    fixed.push(
      `  --type-${key}: ${token.weight} ${token.size}px/${token.lineHeight} var(--font-${token.family});`,
      `  --type-${key}-size: ${token.size}px;`,
      `  --type-${key}-tracking: ${token.tracking ?? 0}em;`,
    );
  }
  for (const [key, value] of Object.entries(space)) fixed.push(`  --space-${step(key)}: ${value}px;`);
  for (const [name, value] of Object.entries(radius)) fixed.push(`  --radius-${kebab(name)}: ${value}px;`);
  for (const [name, value] of Object.entries(motion.duration)) fixed.push(`  --motion-${name}: ${value}ms;`);
  for (const [name, value] of Object.entries(motion.easing)) fixed.push(`  --ease-${name}: ${value};`);
  for (const [name, value] of Object.entries(layout)) fixed.push(`  --layout-${kebab(name)}: ${value}px;`);

  const block = (selector: string, lines: readonly string[]) => [`${selector} {`, ...lines, "}"].join("\n");
  const indent = (text: string) => text.replace(/^/gmu, "  ");

  const faces = [typeface.display, typeface.text].map((face) =>
    block("@font-face", [
      `  font-family: "${face.family}";`,
      `  src: url("../fonts/${typeface.file}") format("woff2");`,
      "  font-weight: 100 900;",
      "  font-style: normal;",
      // The file is local, so wait for it rather than flash a fallback.
      "  font-display: block;",
      `  font-variation-settings: "ROND" ${face.rond};`,
    ]),
  );

  return [
    header,
    "",
    ...faces.flatMap((face) => [face, ""]),
    block(":root", ["  color-scheme: light;", ...appearanceBlock("light"), ...fixed]),
    "",
    "/* Dark follows the system unless a window pins light; `data-theme` on <html> pins either. */",
    "@media (prefers-color-scheme: dark) {",
    indent(block(':root:not([data-theme="light"])', ["  color-scheme: dark;", ...appearanceBlock("dark")])),
    "}",
    "",
    block(':root[data-theme="dark"]', ["  color-scheme: dark;", ...appearanceBlock("dark")]),
    "",
    "/* Increase Contrast. */",
    "@media (prefers-contrast: more) {",
    indent(block(":root", appearanceBlock("light", true))),
    "}",
    "@media (prefers-contrast: more) and (prefers-color-scheme: dark) {",
    indent(block(':root:not([data-theme="light"])', appearanceBlock("dark", true))),
    "}",
    "@media (prefers-contrast: more) {",
    indent(block(':root[data-theme="dark"]', appearanceBlock("dark", true))),
    "}",
    "",
  ].join("\n");
}

/** The same tokens as data, for the SwiftUI mirror and any other platform. */
export function renderTokensJson(): string {
  return `${JSON.stringify(
    {
      $comment: "Generated from packages/core/src/tokens/tokens.ts. See docs/design/README.md.",
      color,
      typeface,
      font,
      type,
      space,
      radius,
      elevation,
      motion,
      layout,
    },
    null,
    2,
  )}\n`;
}
