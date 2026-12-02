import { asObject, text } from "../json.ts";

/**
 * The saved local pairing. Its shape is BottoCore's `T3Connection`, so the
 * same JSON reads on every Botto client
 * (`Tests/BottoCoreTests/Fixtures/Pairing/single-route-t3-connection.json`).
 */
export interface SavedPairing {
  readonly environmentID: string;
  readonly label?: string;
  readonly accessToken: string;
  readonly projectID?: string;
  readonly workspaceRoot?: string;
  readonly providerInstanceID?: string;
  readonly model?: string;
}

export function readSavedPairing(source: string | undefined): SavedPairing | undefined {
  if (!source) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return undefined;
  }
  const object = asObject(parsed);
  const environmentID = text(object?.["environmentID"]);
  const accessToken = text(object?.["accessToken"]);
  if (!object || environmentID === undefined || !accessToken) return undefined;
  const optional = (key: string) => {
    const value = text(object[key]);
    return value ? { [key]: value } : {};
  };
  return {
    environmentID,
    accessToken,
    ...optional("label"),
    ...optional("projectID"),
    ...optional("workspaceRoot"),
    ...optional("providerInstanceID"),
    ...optional("model"),
  };
}
