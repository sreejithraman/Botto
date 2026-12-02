import { chooseLook, swatch } from "@botto/core/domain";

export const welcomeFaces = [
  { shape: "bot", swatch: "orange", size: 84, rotation: "-6deg" },
  { shape: "egg", swatch: "blue", size: 66, rotation: "6deg" },
  { shape: "flame", swatch: "purple", size: 55, rotation: "-3deg" },
].map(({ shape, swatch: name, ...face }) => ({
  ...face, shape, look: chooseLook(undefined, { shape, color: swatch(name)?.hex }),
}));
