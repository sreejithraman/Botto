/**
 * Finds a file on this computer for Show in Finder and Open with Default App.
 * The engine's data folder comes from the service's own snapshot, never the
 * renderer, and is only ever shown.
 * Open opens the bot's own file, so an edit stays in its folder, as BottoMac
 * opened it; a link swapped in after this check is the one gap, and only a
 * writer already inside the bot's folder can race it.
 * The renderer names the file only as the service handed it over (an output's
 * `relativePath`, or the bot's folder); the path comes from the service again,
 * here, and only a file inside the bot's folder after following links passes,
 * as BottoMac's `MacPreviewItem.output` requires.
 */
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, join, sep } from "node:path";

import { localFileIn } from "../contract/bridge.ts";
import { type BottoService, BottoServiceError } from "../contract/service.ts";

export type LocalFileService = Pick<BottoService, "loadBrain" | "listOutputs" | "snapshot">;

export interface FoundFile {
  /** The real path, with every link followed. */
  readonly path: string;
  readonly kind: "file" | "folder";
}

function failure(code: "invalid" | "notFound", message: string): BottoServiceError {
  return new BottoServiceError({ code, message });
}

async function real(path: string): Promise<string | undefined> {
  try {
    return await realpath(path);
  } catch {
    return undefined;
  }
}

/** What is at a path now; undefined when it's gone or can't be read, so a race reads as missing. */
async function kindAt(path: string): Promise<"file" | "folder" | "other" | undefined> {
  try {
    const found = await stat(path);
    return found.isFile() ? "file" : found.isDirectory() ? "folder" : "other";
  } catch {
    return undefined;
  }
}

export async function findLocalFile(service: LocalFileService, value: unknown): Promise<FoundFile> {
  const file = localFileIn(value);
  if (!file) throw failure("invalid", "That file isn’t in Botto’s folder.");
  if (file.kind === "engineData") {
    const { dataFolder } = (await service.snapshot()).engine;
    const folder = dataFolder && isAbsolute(dataFolder) ? await real(dataFolder) : undefined;
    if (!folder || (await kindAt(folder)) !== "folder") throw failure("notFound", "The engine’s data folder isn’t on this computer.");
    return { path: folder, kind: "folder" };
  }
  const { workspaceRoot } = await service.loadBrain();
  const root = isAbsolute(workspaceRoot) ? await real(workspaceRoot) : undefined;
  if (!root || (await kindAt(root)) !== "folder") throw failure("notFound", "Botto’s folder isn’t on this computer.");
  if (file.kind === "botFolder") return { path: root, kind: "folder" };

  // Only a file the service lists right now.
  const listed = (await service.listOutputs()).some((output) => output.relativePath === file.relativePath);
  if (!listed) throw failure("notFound", "That file isn’t in Botto’s folder anymore.");
  const path = await real(join(root, file.relativePath));
  if (!path) throw failure("notFound", "That file isn’t in Botto’s folder anymore.");
  // A link may point anywhere; what it reaches must still be inside the folder.
  if (!path.startsWith(root + sep)) throw failure("invalid", "That file isn’t in Botto’s folder.");
  const kind = await kindAt(path);
  if (!kind) throw failure("notFound", "That file isn’t in Botto’s folder anymore.");
  if (kind !== "file") throw failure("invalid", "That isn’t a file in Botto’s folder.");
  return { path, kind: "file" };
}
