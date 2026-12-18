"use node";

import { decryptValue, encryptValue } from "../encryption";

export function decryptStoredEntry(
  entries: Array<{ key: string; value: string }>,
  key: string,
): string | null {
  const entry = entries.find((item) => item.key === key);
  return entry ? decryptValue(entry.value) : null;
}

export function decryptCredentialMap(
  entries: Array<{ key: string; value: string }>,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const entry of entries) {
    resolved[entry.key] = decryptValue(entry.value);
  }
  return resolved;
}

export function encryptCredentialEntries(
  entries: Array<{ key: string; value: string }>,
): Array<{ key: string; value: string }> {
  return entries.map((entry) => ({
    key: entry.key,
    value: encryptValue(entry.value),
  }));
}
