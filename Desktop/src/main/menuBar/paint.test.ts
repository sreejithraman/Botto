import { avatarFrame } from "open-bot-avatar";
import { describe, expect, test } from "vitest";

import { shapes } from "../../core/look.ts";
import { flattenPath, paintFace } from "./paint.ts";

const frameOf = (id: string) =>
  avatarFrame(shapes.find((shape) => shape.id === id)!.definition, { depth: 0, state: "idle", mood: "neutral", time: 0 });
const total = (alpha: Uint8Array) => alpha.reduce((sum, value) => sum + value, 0);

describe("the menu bar face", () => {
  test("paints every catalog shape, awake and resting, at 1x and 2x", () => {
    for (const shape of shapes) {
      for (const scale of [1, 2]) {
        for (const resting of [false, true]) {
          const { side, alpha } = paintFace(frameOf(shape.id), { points: 18, scale, resting });
          expect(side, shape.id).toBe(18 * scale);
          expect(total(alpha), shape.id).toBeGreaterThan(0);
        }
      }
    }
  });

  test("fills the square with a point of margin on each side, centred", () => {
    const { side, alpha } = paintFace(frameOf("bot"), { points: 18, scale: 2, resting: false });
    const painted = [...alpha.keys()].filter((index) => alpha[index]! > 0);
    const columns = painted.map((index) => index % side);
    const rows = painted.map((index) => Math.floor(index / side));
    const width = Math.max(...columns) - Math.min(...columns) + 1;
    const height = Math.max(...rows) - Math.min(...rows) + 1;
    expect(Math.max(width, height)).toBeGreaterThanOrEqual(side - 4 - 1);
    expect(Math.max(width, height)).toBeLessThanOrEqual(side - 4 + 1);
    expect(Math.abs(Math.min(...columns) - (side - 1 - Math.max(...columns)))).toBeLessThanOrEqual(1);
  });

  test("cuts the eyes out awake, and closes and dims them resting", () => {
    const frame = frameOf("bot");
    const noEyes = { ...frame, shapes: frame.shapes.filter((shape) => shape.kind !== "eye") };
    for (const scale of [1, 2]) {
      const blank = total(paintFace(noEyes, { points: 18, scale, resting: false }).alpha);
      const awake = total(paintFace(frame, { points: 18, scale, resting: false }).alpha);
      const resting = total(paintFace(frame, { points: 18, scale, resting: true }).alpha);
      const restingBlank = total(paintFace(noEyes, { points: 18, scale, resting: true }).alpha);
      // Open eyes are holes; closed ones are smaller holes, still at least a couple of pixels at 1x.
      expect(blank - awake).toBeGreaterThan(0);
      expect(restingBlank - resting).toBeGreaterThanOrEqual(2 * 255 * 0.5);
      expect(resting * 2).toBeGreaterThan(awake);
      expect(Math.max(...paintFace(frame, { points: 18, scale, resting: true }).alpha)).toBeLessThanOrEqual(128);
    }
  });
});

describe("paintFace's fill", () => {
  const identity = [1, 0, 0, 1, 0, 0] as const;
  // A square with a square inside it, both drawn the same way round.
  const nested = (evenOdd: boolean) => ({
    paths: [{ id: "p", d: "M0 0L100 0L100 100L0 100Z M30 30L70 30L70 70L30 70Z", evenOdd, box: { x: 0, y: 0, w: 100, h: 100 } }],
    root: [...identity] as [number, number, number, number, number, number],
    shapes: [{ kind: "slice" as const, key: "s", path: "p", matrix: [...identity] as [number, number, number, number, number, number] }],
  });
  const centre = (evenOdd: boolean) => {
    const { side, alpha } = paintFace(nested(evenOdd), { points: 18, scale: 2, resting: false });
    return alpha[(side / 2) * side + side / 2];
  };

  test("leaves an even-odd hole open, and fills it by the non-zero rule", () => {
    expect(centre(true)).toBe(0);
    expect(centre(false)).toBe(255);
  });

  test("cuts a path eye and a stroked arc eye out of the body", () => {
    // The arc is a straight line, so only its stroke can cut anything.
    const frame = nested(false);
    const solid = total(paintFace(frame, { points: 18, scale: 2, resting: false }).alpha);
    const withEye = (mark: Parameters<typeof paintFace>[0]["shapes"][number]) =>
      total(paintFace({ ...frame, shapes: [...frame.shapes, mark] }, { points: 18, scale: 2, resting: false }).alpha);
    const matrix = [...identity] as [number, number, number, number, number, number];
    expect(withEye({ kind: "eye", key: "eye-0", matrix, mark: { shape: "path", d: "M40 40L60 40L60 60L40 60Z" } })).toBeLessThan(solid);
    expect(withEye({ kind: "eye", key: "eye-0", matrix, mark: { shape: "arc", d: "M40 50L60 50", strokeWidth: 4 } })).toBeLessThan(solid);
  });
});

describe("flattenPath", () => {
  test("reads lines, curves and arcs into closed outlines", () => {
    const [square] = flattenPath("M0 0L10 0L10 10L0 10Z");
    expect(square).toEqual([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
    // A circle of radius 5 from two arcs: every point on it.
    const [circle] = flattenPath("M0 5A5 5 0 0 1 10 5A5 5 0 0 1 0 5Z");
    for (const [x, y] of circle!) expect(Math.hypot(x - 5, y - 5)).toBeCloseTo(5, 6);
    expect(flattenPath("M0 0C0 10 10 10 10 0Q5 -5 0 0Z")[0]!.length).toBeGreaterThan(20);
  });

  test("reads relative commands from the current point", () => {
    expect(flattenPath("m2 2l3 0l0 3z")[0]).toEqual([[2, 2], [5, 2], [5, 5], [2, 2]]);
  });

  test("refuses what a face never uses, rather than drawing it wrong", () => {
    expect(() => flattenPath("M0 0S1 1 2 2Z")).toThrow(/isn't one a face uses/u);
    expect(() => flattenPath("M0 0L1 1Z 3 4")).toThrow();
    expect(() => flattenPath("M0 0L1")).toThrow(/cut short/u);
  });
});
