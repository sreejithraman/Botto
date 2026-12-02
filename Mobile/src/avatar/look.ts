import type { BotLook, TextureId } from "@botto/core/contract";
import { mixColor, palette, resolveLook, smallEdge, textures } from "@botto/core/domain";
import { DEFAULT_DEPTH, validateAvatar } from "open-bot-avatar";

export function drawnLook(look: BotLook | undefined) {
  return resolveLook(look, {
    validate: (definition) => {
      const checked = validateAvatar(definition);
      return checked.ok ? checked.value : undefined;
    },
  });
}

export function isMaterial(texture: TextureId): texture is "fluffy" | "glass" {
  return texture === "fluffy" || texture === "glass";
}

const swatchColors = new Set(palette.map(({ hex }) => hex.toLowerCase()));

export function avatarFinish(texture: TextureId, color: string, size: number) {
  const { engine, host } = textures.find(({ id }) => id === texture)!;
  const body = host?.body ? mixColor(color, host.body.mix, host.body.amount) : color;
  const eye = host?.eyes ? mixColor(color, host.eyes.mix, host.eyes.amount) : undefined;
  const rgb = parseInt(body.slice(1), 16);
  const luminance = 0.2126 * (rgb >> 16) + 0.7152 * ((rgb >> 8) & 255) + 0.0722 * (rgb & 255);
  const ink = eye ?? (swatchColors.has(body) || luminance >= 110 ? "#000000d9" : "#ffffffe6");
  return { body, ink, depth: engine.depth ?? DEFAULT_DEPTH, edge: smallEdge(body, size), host };
}
