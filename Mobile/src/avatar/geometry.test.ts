import { validateAvatar, type RenderOptions } from "open-bot-avatar";
import fixtures from "../../../AppTests/Fixtures/OpenBotAvatarParity/OpenBotAvatarParity.json";
import { avatarGeometry } from "./geometry";

function attributes(markup: string): Record<string, string> {
  return Object.fromEntries(Array.from(markup.matchAll(/([\w-]+)="([^"]*)"/g), ([, name, value]) => [name, value]));
}

function matrix(value: string) {
  return value.slice(7, -1).split(/[ ,]+/).map(Number);
}

// Read the upstream SVG's paint order, resolving <use> from its own <defs>.
function reference(svg: string) {
  const [, definitions, root, body] = /<defs>(.*?)<\/defs><g transform="([^"]*)" fill="[^"]*">(.*)<\/g><\/svg>/.exec(svg)!;
  const paths = new Map(Array.from(definitions.matchAll(/<path ([^>]*?)\/>/g), ([, raw]) => {
    const { id, d, "fill-rule": fillRule } = attributes(raw);
    return [`#${id}`, { d, evenOdd: fillRule === "evenodd" }];
  }));
  const layers = Array.from(body.matchAll(/<use ([^>]*?)\/>|<g transform="([^"]*)">(.*?)<\/g>/g), ([, use, transform, content]) => {
    if (use) {
      const { href, transform } = attributes(use);
      return { kind: "slice", matrix: matrix(transform), ...paths.get(href)! };
    }
    const projection = matrix(transform);
    if (content.startsWith("<rect")) {
      const { x, y, width, height, rx } = attributes(content);
      return { kind: "pill", matrix: projection, x: +x, y: +y, width: +width, height: +height, radius: +rx };
    }
    const [, stops, path] = /^(?:<linearGradient ([^>]+)>.*?<\/linearGradient>)?<path ([^>]+)\/>$/.exec(content)!;
    const { d, "stroke-width": width } = attributes(path);
    if (stops) {
      const { x1, y1, x2, y2 } = attributes(stops);
      const colors = Array.from(content.matchAll(/stop-color="([^"]+)"/g), ([, color]) => color);
      return { kind: "ribbon", matrix: projection, d, gradient: { x1: +x1, y1: +y1, x2: +x2, y2: +y2, stops: colors } };
    }
    return width
      ? { kind: "arc", matrix: projection, d, strokeWidth: +width }
      : { kind: "eye", matrix: projection, d };
  });
  return { root: matrix(root), layers };
}

function rounded(value: unknown, key?: string): unknown {
  const round = (n: number, scale: number) => Math.round(n * scale) / scale || 0;
  if (Array.isArray(value)) {
    if (key === "root" || key === "matrix") return value.map((n, i) => round(n, i < 4 ? 10_000 : 100));
    return value.map((item) => rounded(item));
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, rounded(item, name)]));
  }
  return typeof value === "number" ? round(value, 100) : value;
}

test.each(fixtures.cases)("$name matches the independent SVG's projected geometry and paint order", ({ definition, options, svg }) => {
  const validated = validateAvatar(definition);
  if (!validated.ok) throw new Error(validated.errors.join(", "));
  const actual = avatarGeometry(validated.value, {
    ...options, color: fixtures.color, eyeColor: fixtures.eyeColor,
  } as RenderOptions);
  const expected = reference(svg);
  expect(rounded(actual.root, "root")).toEqual(expected.root);
  expect(actual.layers).toHaveLength(expected.layers.length);
  actual.layers.forEach((layer, index) => expect(rounded(layer)).toEqual(expected.layers[index]));
});
