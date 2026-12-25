import { decryptValue, encryptValue } from "../encryption";

type StoredEntry = { key: string; value: string };

export async function decryptStoredEntry(
  entries: StoredEntry[],
  key: string,
): Promise<string | null> {
  const entry = entries.find((item) => item.key === key);
  return entry ? await decryptValue(entry.value) : null;
}

export async function decryptCredentialMap(
  entries: StoredEntry[],
): Promise<Record<string, string>> {
  return Object.fromEntries(
    await Promise.all(
      entries.map(async (entry) => [entry.key, await decryptValue(entry.value)]),
    ),
  );
}

export function encryptCredentialEntries(
  entries: StoredEntry[],
): Promise<StoredEntry[]> {
  return Promise.all(
    entries.map(async (entry) => ({
      key: entry.key,
      value: await encryptValue(entry.value),
    })),
  );
}
