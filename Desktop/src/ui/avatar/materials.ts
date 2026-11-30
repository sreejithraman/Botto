import type { AvatarMaterial } from "open-bot-avatar/dom";
import { fluffy } from "open-bot-avatar/materials/fluffy";
import { glass } from "open-bot-avatar/materials/glass";

import type { MaterialName } from "./catalog.ts";

/**
 * The engine's material for each stored name. Fluffy and glass need WebGL2;
 * without it the engine draws them flat. Sticker and Neon draw on `flat`.
 */
export const engineMaterials: Readonly<Record<MaterialName, AvatarMaterial>> = { flat: "flat", fluffy, glass };
