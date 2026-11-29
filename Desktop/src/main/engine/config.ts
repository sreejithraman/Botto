import { isAbsolute, join } from "node:path";

/** BottoMac's engine port and data folder, so an existing bot opens unchanged. */
export const defaultEnginePort = 3774;

export interface EngineLocation {
  readonly port: number;
  readonly baseDirectory: string;
}

/**
 * Where the engine listens and keeps its data. Checks and side-by-side runs
 * set `BOTTO_DESKTOP_ENGINE_PORT` and `BOTTO_DESKTOP_ENGINE_DATA` so they never
 * touch the person's own engine.
 */
export function engineLocation(env: NodeJS.ProcessEnv, home: string): EngineLocation {
  const port = env["BOTTO_DESKTOP_ENGINE_PORT"];
  const data = env["BOTTO_DESKTOP_ENGINE_DATA"];
  if (port !== undefined && !/^\d+$/.test(port)) throw new Error("BOTTO_DESKTOP_ENGINE_PORT must be a port number.");
  const number = port === undefined ? defaultEnginePort : Number(port);
  if (number < 1 || number > 65_535) throw new Error("BOTTO_DESKTOP_ENGINE_PORT must be from 1 to 65535.");
  if (data !== undefined && !isAbsolute(data)) throw new Error("BOTTO_DESKTOP_ENGINE_DATA must be an absolute path.");
  return { port: number, baseDirectory: data ?? join(home, ".botto", "t3-server") };
}
