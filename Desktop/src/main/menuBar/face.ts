import { nativeImage, type NativeImage } from "electron";
import { avatarFrame } from "open-bot-avatar";

import type { BotLook } from "../../contract/model.ts";
import { resolveLook } from "../../ui/avatar/catalog.ts";
import { paintFace } from "./paint.ts";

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
 * face is dimmed. A look resolves as the window resolves it, so a custom
 * definition that doesn't validate draws the signature face in both.
 */
export function drawMenuBarFaces(look: BotLook | undefined): MenuBarFaces {
  const frame = avatarFrame(resolveLook(look).definition, { depth: 0, state: "idle", mood: "neutral", time: 0 });
  const draw = (resting: boolean) => {
    const image = nativeImage.createEmpty();
    for (const scale of [1, 2]) {
      const { side, alpha } = paintFace(frame, { points, scale, resting });
      // Black, so only the alpha counts.
      const pixels = Buffer.alloc(side * side * 4);
      alpha.forEach((value, index) => (pixels[index * 4 + 3] = value));
      const bitmap = nativeImage.createFromBitmap(pixels, { width: side, height: side, scaleFactor: scale });
      image.addRepresentation({ scaleFactor: scale, dataURL: `data:image/png;base64,${bitmap.toPNG().toString("base64")}` });
    }
    image.setTemplateImage(true);
    return image;
  };
  return { awake: draw(false), resting: draw(true) };
}
