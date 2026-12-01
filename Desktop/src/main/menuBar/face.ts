import { nativeImage, type NativeImage, WebContentsView } from "electron";
import { type AvatarFrame, avatarFrame } from "open-bot-avatar";

import type { BotLook } from "../../contract/model.ts";
import { resolveLook } from "../../core/look.ts";

/** The menu bar item's two faces, as template images macOS tints to suit the menu bar. */
export interface MenuBarFaces {
  readonly awake: NativeImage;
  readonly resting: NativeImage;
}

/** The face's height in the menu bar, in points. */
const points = 18;

/**
 * The bot's own face in one colour, so macOS can tint it for a light or dark
 * menu bar. Like every face under 44 px it draws flat (W37), with no texture
 * or colour. Awake, its eyes are cut out; resting, they're closed and the
 * face is dimmed. Chromium draws it, in a page with no window, no preload and
 * nothing to load, so it never counts as one of Botto's windows.
 */
export async function drawMenuBarFaces(look: BotLook | undefined): Promise<MenuBarFaces> {
  const frame = avatarFrame(resolveLook(look).definition, { depth: 0, state: "idle", mood: "neutral", time: 0 });
  const page = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await page.webContents.loadURL("about:blank");
    const draw = async (resting: boolean) => {
      const input: PaintInput = { frame: { paths: frame.paths, root: frame.root, shapes: frame.shapes }, points, resting };
      const urls: unknown = await page.webContents.executeJavaScript(`(${paintFace.toString()})(${JSON.stringify(input)})`);
      return templateImage(urls);
    };
    return { awake: await draw(false), resting: await draw(true) };
  } finally {
    page.webContents.close();
  }
}

function templateImage(urls: unknown): NativeImage {
  if (!Array.isArray(urls) || urls.length !== 2 || !urls.every((url) => typeof url === "string" && url.startsWith("data:image/png;base64,"))) {
    throw new Error("The menu bar face didn't draw.");
  }
  const image = nativeImage.createEmpty();
  urls.forEach((dataURL: string, index) => image.addRepresentation({ scaleFactor: index + 1, dataURL }));
  image.setTemplateImage(true);
  return image;
}

/** The few canvas calls `paintFace` makes: the main process has no DOM types. */
interface PaintCanvas {
  width: number;
  height: number;
  getContext(kind: "2d"): PaintContext | null;
  toDataURL(type: "image/png"): string;
}
interface PaintContext {
  fillStyle: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  imageSmoothingQuality: string;
  lineCap: string;
  lineWidth: number;
  beginPath(): void;
  drawImage(image: PaintCanvas, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
  fill(path?: PaintPath, rule?: "evenodd" | "nonzero"): void;
  getImageData(x: number, y: number, width: number, height: number): { readonly data: Uint8ClampedArray };
  roundRect(x: number, y: number, width: number, height: number, radius: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  stroke(path: PaintPath): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
}
type PaintPath = object;
declare const document: { createElement(tag: "canvas"): PaintCanvas };
declare const Path2D: new (d: string) => PaintPath;

interface PaintInput {
  readonly frame: Pick<AvatarFrame, "paths" | "root" | "shapes">;
  readonly points: number;
  readonly resting: boolean;
}

/**
 * Runs in the page, so it uses nothing from outside itself. Paints the frame
 * large, cuts the eyes out, then fits the face into a square `points` high at
 * 1x and 2x, and returns both as PNG data URLs.
 */
function paintFace({ frame, points, resting }: PaintInput): string[] {
  const big = 256;
  const work = document.createElement("canvas");
  work.width = work.height = big;
  const g = work.getContext("2d")!;
  // Shapes sit in a 0 0 100 100 view, inside the root's motion (none here) and their own matrix.
  const within = (matrix: readonly number[]) => {
    g.setTransform(big / 100, 0, 0, big / 100, 0, 0);
    for (const m of [frame.root, matrix]) g.transform(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!);
  };
  const paths = new Map(frame.paths.map((path) => [path.id, path]));
  g.fillStyle = "#000";
  for (const shape of frame.shapes) {
    const path = shape.kind === "slice" ? paths.get(shape.path) : undefined;
    if (!path || shape.kind !== "slice") continue;
    within(shape.matrix);
    g.fill(new Path2D(path.d), path.evenOdd ? "evenodd" : "nonzero");
  }
  g.globalCompositeOperation = "destination-out";
  for (const shape of frame.shapes) {
    if (shape.kind !== "eye") continue;
    const mark = shape.mark;
    within(shape.matrix);
    g.beginPath();
    if (mark.shape === "pill" && resting) {
      // A closed eye: a short line across where the eye was.
      const width = Math.max(mark.width, mark.height * 0.8);
      const height = Math.min(mark.width, mark.height) * 0.55;
      g.roundRect(mark.x + (mark.width - width) / 2, mark.y + (mark.height - height) / 2, width, height, height / 2);
      g.fill();
    } else if (mark.shape === "pill") {
      g.roundRect(mark.x, mark.y, mark.width, mark.height, mark.radius);
      g.fill();
    } else if (mark.shape === "arc") {
      g.lineWidth = mark.strokeWidth;
      g.lineCap = "round";
      g.stroke(new Path2D(mark.d));
    } else {
      g.fill(new Path2D(mark.d));
    }
  }
  // Fit what was painted, whatever its shape, edge to edge less a point.
  const pixels = g.getImageData(0, 0, big, big).data;
  let left = big;
  let top = big;
  let right = 0;
  let bottom = 0;
  for (let y = 0; y < big; y += 1) {
    for (let x = 0; x < big; x += 1) {
      if (pixels[(y * big + x) * 4 + 3]! <= 8) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);
  return [1, 2].map((scale) => {
    const side = points * scale;
    const out = document.createElement("canvas");
    out.width = out.height = side;
    const o = out.getContext("2d")!;
    o.imageSmoothingQuality = "high";
    o.globalAlpha = resting ? 0.5 : 1;
    const fit = (side - 2 * scale) / Math.max(width, height);
    o.drawImage(work, left, top, width, height, (side - width * fit) / 2, (side - height * fit) / 2, width * fit, height * fit);
    return out.toDataURL("image/png");
  });
}
