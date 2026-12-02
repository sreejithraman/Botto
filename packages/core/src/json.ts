export type JsonObject = Record<string, unknown>;

export function asObject(value: unknown): JsonObject | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : undefined;
}

export function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function parseJSON(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

export function parseObject(source: string): JsonObject | undefined {
  return asObject(parseJSON(source));
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The objects in a JSON array, skipping anything else. */
export function objects(value: unknown): JsonObject[] {
  return list(value).flatMap((entry) => {
    const object = asObject(entry);
    return object ? [object] : [];
  });
}
