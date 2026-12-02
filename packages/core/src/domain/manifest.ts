/**
 * The bot's `bot.json`, BottoCore's `T3BotManifest`. Every Botto client reads
 * and writes this one file in the bot's workspace, so it is read leniently,
 * keeps keys this build doesn't know, and is written the way BottoCore's
 * `JSONEncoder` writes it (sorted keys, Swift's pretty spacing), so a save from
 * the desktop doesn't rewrite every line for the phone.
 */
import type { ModelRef } from "../contract/model.ts";
import { asObject, type JsonObject, text } from "../json.ts";

export const manifestPath = "bot.json";
export const defaultBotName = "Botto";
/** Where a new bot's workspace lives on the engine's Mac. */
export const defaultWorkspaceRoot = "~/.botto/bots/main";

export interface Manifest {
  readonly displayName: string;
  readonly description: string;
  /** The Main Space's T3 thread ID. Only the service sets it. */
  readonly mainThreadID?: string;
  readonly providerInstanceID?: string;
  readonly model?: string;
  /** The file as read, so the look and keys this build doesn't model are written back as they were. */
  readonly raw: JsonObject;
}

export const defaultManifest: Manifest = { displayName: defaultBotName, description: "", raw: {} };

/** Undefined when the file isn't a manifest (no `displayName`). */
export function readManifest(source: string): Manifest | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return undefined;
  }
  const raw = asObject(parsed);
  const displayName = text(raw?.["displayName"]);
  if (!raw || displayName === undefined) return undefined;
  const mainThreadID = text(raw["mainThreadID"]);
  const providerInstanceID = text(raw["providerInstanceID"]);
  const model = text(raw["model"]);
  return {
    displayName,
    description: text(raw["description"]) ?? "",
    ...(mainThreadID !== undefined ? { mainThreadID } : {}),
    ...(providerInstanceID !== undefined ? { providerInstanceID } : {}),
    ...(model !== undefined ? { model } : {}),
    raw,
  };
}

export function encodeManifest(manifest: Manifest): string {
  const { raw, ...fields } = manifest;
  const value: JsonObject = { ...raw };
  for (const key of ["mainThreadID", "providerInstanceID", "model"] as const) delete value[key];
  return `${swiftJSON({ ...value, ...fields }, "")}\n`;
}

export function defaultModel(manifest: Manifest): ModelRef | undefined {
  return manifest.providerInstanceID && manifest.model
    ? { providerInstanceId: manifest.providerInstanceID, model: manifest.model }
    : undefined;
}

/** `JSONEncoder` with `.prettyPrinted, .sortedKeys, .withoutEscapingSlashes`. */
function swiftJSON(value: unknown, indent: string): string {
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return `[\n\n${indent}]`;
    return `[\n${value.map((entry) => inner + swiftJSON(entry, inner)).join(",\n")}\n${indent}]`;
  }
  const object = asObject(value);
  if (object) {
    const keys = Object.keys(object)
      .filter((key) => object[key] !== undefined)
      .sort();
    if (keys.length === 0) return `{\n\n${indent}}`;
    return `{\n${keys.map((key) => `${inner}${JSON.stringify(key)} : ${swiftJSON(object[key], inner)}`).join(",\n")}\n${indent}}`;
  }
  return JSON.stringify(value) ?? "null";
}
