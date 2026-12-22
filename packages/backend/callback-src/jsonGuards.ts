import type { JsonObject, JsonValue } from "./types.js";

export function isJsonObject(
  value: JsonValue | undefined,
): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function trimmedString(
  value: JsonValue | undefined,
): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}
