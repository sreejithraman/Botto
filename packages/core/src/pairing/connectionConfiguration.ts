import { asObject, type JsonObject, parseObject } from "../json.ts";
import type { SavedPairing } from "./savedPairing.ts";

/** The JSON stored in the SwiftUI app's connection Keychain item. */
export interface ConnectionConfiguration {
  readonly id: string;
  readonly serverURL: string;
  readonly username: string;
  readonly password: string;
  readonly connectionHeaders: Readonly<Record<string, string>>;
  readonly installID?: string;
  readonly nativeCredential?: { readonly refreshToken: string; readonly provider: string };
  readonly t3?: SavedPairing;
  readonly alternateRoutes?: readonly string[];
  readonly lastReachedRoute?: string;
  /** The origin of the existing file cache after changing the primary route. */
  readonly artifactCacheOrigin?: string;
}

const decodedBytes = new WeakMap<ConnectionConfiguration, { source: string; snapshot: string }>();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;

function optionalStrings<Key extends string>(object: JsonObject, keys: readonly Key[]): Partial<Record<Key, string>> | undefined {
  const fields: Partial<Record<Key, string>> = {};
  for (const key of keys) {
    const value = object[key];
    if (value == null) continue;
    if (typeof value !== "string") return undefined;
    fields[key] = value;
  }
  return fields;
}

function decodeT3(value: unknown): SavedPairing | undefined {
  const object = asObject(value);
  if (!object) return undefined;
  const { environmentID, accessToken } = object;
  if (typeof environmentID !== "string" || typeof accessToken !== "string") return undefined;
  const optional = optionalStrings(object, ["label", "projectID", "workspaceRoot", "providerInstanceID", "model"]);
  return optional && { environmentID, accessToken, ...optional };
}

function decodeNativeCredential(value: unknown): ConnectionConfiguration["nativeCredential"] {
  const object = asObject(value);
  if (!object) return undefined;
  const { refreshToken, provider } = object;
  if (typeof refreshToken !== "string" || typeof provider !== "string") return undefined;
  return { refreshToken, provider };
}

function isHeaderMap(value: unknown): value is Record<string, string> {
  const object = asObject(value);
  return object !== undefined && Object.values(object).every((item) => typeof item === "string");
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function decodeConnectionConfiguration(source: string): ConnectionConfiguration | undefined {
  const object = parseObject(source);
  if (!object) return undefined;
  const { id, serverURL, username, password, connectionHeaders, alternateRoutes } = object;
  if (typeof id !== "string" || !uuid.test(id) || typeof serverURL !== "string" ||
      typeof username !== "string" || typeof password !== "string" || !isHeaderMap(connectionHeaders)) return undefined;
  if (alternateRoutes != null && !isStringArray(alternateRoutes)) return undefined;
  const optional = optionalStrings(object, ["installID", "lastReachedRoute", "artifactCacheOrigin"]);
  const t3 = decodeT3(object["t3"]);
  const nativeCredential = decodeNativeCredential(object["nativeCredential"]);
  if (!optional || (object["t3"] != null && !t3) || (object["nativeCredential"] != null && !nativeCredential)) return undefined;

  const configuration: ConnectionConfiguration = {
    id, serverURL, username, password, connectionHeaders, ...optional,
    ...(t3 && { t3 }),
    ...(nativeCredential && { nativeCredential }),
    ...(alternateRoutes == null ? {} : { alternateRoutes }),
  };
  decodedBytes.set(configuration, { source, snapshot: JSON.stringify(configuration) });
  return configuration;
}

export function encodeConnectionConfiguration(configuration: ConnectionConfiguration): string {
  const json = JSON.stringify(configuration);
  const decoded = decodedBytes.get(configuration);
  // Foundation's unsorted encoder can use a different key order for each write.
  if (decoded?.snapshot === json) return decoded.source;
  return json.replaceAll("/", "\\/");
}
