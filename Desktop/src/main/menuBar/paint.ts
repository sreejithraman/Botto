import type { AvatarFrame, EyeMark, Matrix } from "open-bot-avatar";

type Point = readonly [number, number];
type Polygon = readonly Point[];

/** One painted face: straight alpha, one byte per pixel, row by row. */
export interface FaceMask {
  readonly side: number;
  readonly alpha: Uint8Array;
}

/** Samples per pixel along each axis. */
const samples = 4;

/**
 * Paints an avatar frame as a one-colour face `points` high at `scale`
 * pixels per point: the body filled, the eyes cut out (or, resting, closed to
 * a line and the face dimmed), fitted with a point of margin on each side. Plain
 * TypeScript, so the main process draws it without a page.
 */
export function paintFace(
  frame: Pick<AvatarFrame, "paths" | "root" | "shapes">,
  options: { readonly points: number; readonly scale: number; readonly resting: boolean },
): FaceMask {
  const paths = new Map(frame.paths.map((path) => [path.id, path]));
  const bodies: { readonly polygons: Polygon[]; readonly evenOdd: boolean }[] = [];
  const eyes: { readonly mark: EyeMark; readonly matrix: Matrix }[] = [];
  for (const shape of frame.shapes) {
    if (shape.kind === "slice") {
      const path = paths.get(shape.path);
      if (!path) continue;
      const place = multiply(frame.root, shape.matrix);
      bodies.push({ polygons: flattenPath(path.d).map((polygon) => polygon.map((point) => apply(place, point))), evenOdd: path.evenOdd });
    } else if (shape.kind === "eye") {
      eyes.push({ mark: shape.mark, matrix: multiply(frame.root, shape.matrix) });
    }
  }
  const all = bodies.flatMap((body) => body.polygons.flat());
  if (all.length === 0) throw new Error("The face has no body to paint.");

  // Fit the body into the square with a point of margin on each side, centred.
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const side = Math.round(options.points * options.scale);
  const grid = side * samples;
  const fit = ((options.points - 2) * options.scale * samples) / Math.max(right - left, bottom - top, 1e-6);
  const view: Matrix = [
    fit, 0, 0, fit,
    (grid - (right - left) * fit) / 2 - left * fit,
    (grid - (bottom - top) * fit) / 2 - top * fit,
  ];

  const body = new Uint8Array(grid * grid);
  for (const shape of bodies) fill(body, grid, shape.polygons.map((polygon) => polygon.map((point) => apply(view, point))), shape.evenOdd);
  const cut = new Uint8Array(grid * grid);
  // A closed eye stays at least this many samples thick, so it shows at 1x too.
  const thinnest = samples * options.scale * 1.1;
  for (const eye of eyes) {
    const place = multiply(view, eye.matrix);
    const unit = Math.sqrt(Math.abs(place[0] * place[3] - place[1] * place[2]));
    for (const polygon of eyeShape(eye.mark, options.resting, thinnest / unit)) {
      fill(cut, grid, [polygon.map((point) => apply(place, point))], false);
    }
  }

  const alpha = new Uint8Array(side * side);
  const strength = options.resting ? 0.5 : 1;
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      let covered = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        const row = (y * samples + sy) * grid + x * samples;
        for (let sx = 0; sx < samples; sx += 1) covered += body[row + sx]! & ~cut[row + sx]! & 1;
      }
      alpha[y * side + x] = Math.round((covered / (samples * samples)) * strength * 255);
    }
  }
  return { side, alpha };
}

/** The eye, open or closed, as polygons in its own plane. */
function eyeShape(mark: EyeMark, resting: boolean, thinnest: number): Polygon[] {
  if (mark.shape === "pill") {
    if (!resting) return [roundedRect(mark.x, mark.y, mark.width, mark.height, mark.radius)];
    // Closed: a short line across where the eye was.
    const width = Math.max(mark.width, mark.height * 0.8);
    const height = Math.max(Math.min(mark.width, mark.height) * 0.55, thinnest);
    const x = mark.x + (mark.width - width) / 2;
    const y = mark.y + (mark.height - height) / 2;
    return [roundedRect(x, y, width, height, height / 2)];
  }
  if (mark.shape === "path") return flattenPath(mark.d);
  // A stroked arc with round caps: discs along it, close enough to overlap.
  const radius = mark.strokeWidth / 2;
  const discs: Polygon[] = [];
  for (const line of flattenPath(mark.d, { open: true })) {
    line.forEach(([x, y], index) => {
      const [nx, ny] = line[index + 1] ?? [x, y];
      const steps = Math.max(1, Math.ceil(Math.hypot(nx - x, ny - y) / (radius / 2)));
      for (let step = 0; step < steps; step += 1) {
        const [cx, cy] = [x + ((nx - x) * step) / steps, y + ((ny - y) * step) / steps];
        discs.push(roundedRect(cx - radius, cy - radius, 2 * radius, 2 * radius, radius));
      }
    });
  }
  return discs;
}

function roundedRect(x: number, y: number, width: number, height: number, radius: number): Polygon {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const corners: [number, number, number][] = [
    [x + width - r, y + r, -Math.PI / 2],
    [x + width - r, y + height - r, 0],
    [x + r, y + height - r, Math.PI / 2],
    [x + r, y + r, Math.PI],
  ];
  const points: Point[] = [];
  for (const [cx, cy, start] of corners) {
    for (let step = 0; step <= 6; step += 1) {
      const angle = start + (step / 6) * (Math.PI / 2);
      points.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
    }
  }
  return points;
}

/** Marks every sample whose centre the polygons cover, by the non-zero or even-odd rule. */
function fill(mask: Uint8Array, grid: number, polygons: readonly Polygon[], evenOdd: boolean): void {
  const edges: [number, number, number, number][] = [];
  for (const polygon of polygons) {
    for (let i = 0; i < polygon.length; i += 1) {
      const [x0, y0] = polygon[i]!;
      const [x1, y1] = polygon[(i + 1) % polygon.length]!;
      if (y0 !== y1) edges.push([x0, y0, x1, y1]);
    }
  }
  const crossings: [number, number][] = [];
  for (let row = 0; row < grid; row += 1) {
    const y = row + 0.5;
    crossings.length = 0;
    for (const [x0, y0, x1, y1] of edges) {
      if ((y0 <= y && y < y1) || (y1 <= y && y < y0)) crossings.push([x0 + ((y - y0) / (y1 - y0)) * (x1 - x0), y1 > y0 ? 1 : -1]);
    }
    crossings.sort((a, b) => a[0] - b[0]);
    let winding = 0;
    for (let i = 0; i < crossings.length - 1; i += 1) {
      winding = evenOdd ? winding ^ 1 : winding + crossings[i]![1];
      if (winding === 0) continue;
      const from = Math.max(0, Math.ceil(crossings[i]![0] - 0.5));
      const to = Math.min(grid - 1, Math.floor(crossings[i + 1]![0] - 0.5));
      for (let x = from; x <= to; x += 1) mask[row * grid + x] = 1;
    }
  }
}

/**
 * The outlines of an SVG path as closed polygons. Open Bot Avatar writes
 * absolute M, L, H, V, C, Q, A and Z; relative forms are read too. Anything
 * else throws, so a face never draws wrong without saying so. With `open`,
 * lines too short to enclose anything are kept, for strokes.
 */
export function flattenPath(d: string, options?: { readonly open?: boolean }): Point[][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/gu) ?? [];
  const polygons: Point[][] = [];
  let current: Point[] = [];
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  let command = "";
  let i = 0;
  const number = () => {
    const token = tokens[i++];
    const value = Number(token);
    if (token === undefined || Number.isNaN(value)) throw new Error(`The path "${d.slice(0, 40)}" is cut short.`);
    return value;
  };
  const close = () => {
    if (current.length > (options?.open ? 0 : 2)) polygons.push(current);
    current = [];
  };
  const to = (point: Point) => {
    current.push(point);
    at = point;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/u.test(tokens[i]!)) command = tokens[i++]!;
    const relative = command === command.toLowerCase();
    const base: Point = relative ? at : [0, 0];
    const point = (): Point => [base[0] + number(), base[1] + number()];
    switch (command.toUpperCase()) {
      case "M": {
        close();
        start = point();
        to(start);
        // Further pairs after a move are lines.
        command = relative ? "l" : "L";
        break;
      }
      case "L":
        to(point());
        break;
      case "H":
        to([base[0] + number(), at[1]]);
        break;
      case "V":
        to([at[0], base[1] + number()]);
        break;
      case "C": {
        const from = at;
        const [c1, c2, end] = [point(), point(), point()];
        for (let t = 1; t <= 12; t += 1) to(cubic(from, c1, c2, end, t / 12));
        break;
      }
      case "Q": {
        const from = at;
        const [c, end] = [point(), point()];
        for (let t = 1; t <= 10; t += 1) to(quadratic(from, c, end, t / 10));
        break;
      }
      case "A": {
        const [rx, ry, rotation, large, sweep] = [number(), number(), number(), number(), number()];
        const end = point();
        for (const p of arc(at, end, rx, ry, rotation, large !== 0, sweep !== 0)) to(p);
        break;
      }
      case "Z":
        to(start);
        close();
        at = start;
        // Numbers straight after a close have no command.
        command = "";
        break;
      default:
        throw new Error(`The path command "${command}" isn't one a face uses.`);
    }
  }
  close();
  return polygons;
}

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}

function quadratic(p0: Point, p1: Point, p2: Point, t: number): Point {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
}

/** Points along an SVG elliptical arc, after its start (SVG 1.1, F.6.5). */
function arc(from: Point, end: Point, rx: number, ry: number, degrees: number, large: boolean, sweep: boolean): Point[] {
  if (rx === 0 || ry === 0) return [end];
  const phi = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const dx = (from[0] - end[0]) / 2;
  const dy = (from[1] - end[1]) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  let [a, b] = [Math.abs(rx), Math.abs(ry)];
  const grow = (x1 * x1) / (a * a) + (y1 * y1) / (b * b);
  if (grow > 1) [a, b] = [a * Math.sqrt(grow), b * Math.sqrt(grow)];
  const numerator = a * a * b * b - a * a * y1 * y1 - b * b * x1 * x1;
  const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, numerator / (a * a * y1 * y1 + b * b * x1 * x1)));
  const cx1 = (factor * a * y1) / b;
  const cy1 = (-factor * b * x1) / a;
  const cx = cos * cx1 - sin * cy1 + (from[0] + end[0]) / 2;
  const cy = sin * cx1 + cos * cy1 + (from[1] + end[1]) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const theta = angle(1, 0, (x1 - cx1) / a, (y1 - cy1) / b);
  let delta = angle((x1 - cx1) / a, (y1 - cy1) / b, (-x1 - cx1) / a, (-y1 - cy1) / b);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const steps = Math.max(2, Math.ceil(Math.abs(delta) / (Math.PI / 12)));
  const points: Point[] = [];
  for (let step = 1; step <= steps; step += 1) {
    const t = theta + (delta * step) / steps;
    const ex = a * Math.cos(t);
    const ey = b * Math.sin(t);
    points.push([cos * ex - sin * ey + cx, sin * ex + cos * ey + cy]);
  }
  points[points.length - 1] = end;
  return points;
}

/** `outer` after `inner`, in SVG's (a b c d e f) order. */
function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

function apply([a, b, c, d, e, f]: Matrix, [x, y]: Point): Point {
  return [a * x + c * y + e, b * x + d * y + f];
}
