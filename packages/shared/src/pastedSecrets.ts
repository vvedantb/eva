import type { Id } from "@eva/backend";
import { ENV_VAR_NAME } from "./envVars";
import { KEY_SHAPES } from "./redactSecrets";

export type PastedSecret = { name: string; value: string };

/** Where a pasted secret is saved. `inChat`: the id of the chat, or of a message in it, whose running sandbox gets it at once. */
export type SecretTarget = { repoId: Id<"githubRepos">; inChat?: string };

const MIN_KEY_LENGTH = 20;
const PRIVATE_KEY = "-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\\s\\S]+?-----END [A-Z0-9 ]*PRIVATE KEY-----";
const SHAPES = [{ name: "PRIVATE_KEY", source: PRIVATE_KEY }, ...KEY_SHAPES].map(({ name, source }) => ({
  name,
  pattern: new RegExp(source, "g"),
}));

const SECRET_BY_ITS_NAME =
  /(?<![A-Za-z0-9_])[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*[ \t]*[=:][ \t]*["'`]?((?!\/)[A-Za-z0-9+/_=-]{16,})/g;
const NAME_BEFORE_VALUE = /(?<![A-Za-z0-9_])([A-Z][A-Z0-9_]+)[ \t]*[=:][ \t]*["'`]?$/;
const NAME_LOOKBACK_CHARS = 200;
const PUBLIC_NAME = /^(?:VITE|NEXT_PUBLIC|EXPO_PUBLIC|NUXT_PUBLIC|REACT_APP|PUBLIC)_/;

function unusedName(name: string, used: ReadonlySet<string>): string {
  let candidate = name;
  for (let count = 2; used.has(candidate); count++) candidate = `${name}_${count}`;
  return candidate;
}

/** The keys in a text, in order, each once, with a name to save it under. */
export function findPastedSecrets(text: string): PastedSecret[] {
  const found: { start: number; end: number; value: string; name: string }[] = [];
  const add = (start: number, value: string, usualName: string) => {
    const end = start + value.length;
    const looksGenerated = /\d/.test(value);
    const overlaps = found.some((other) => start < other.end && other.start < end);
    if (!looksGenerated || overlaps) return;
    const before = text.slice(Math.max(0, start - NAME_LOOKBACK_CHARS), start);
    found.push({ start, end, value, name: NAME_BEFORE_VALUE.exec(before)?.[1] ?? usualName });
  };
  for (const { name, pattern } of SHAPES) {
    for (const match of text.matchAll(pattern)) {
      if (match[0].length >= MIN_KEY_LENGTH) add(match.index, match[0], name);
    }
  }
  for (const match of text.matchAll(SECRET_BY_ITS_NAME)) {
    add(match.index + match[0].length - match[1].length, match[1], "API_KEY");
  }

  const names = new Set<string>();
  const secrets = new Map<string, PastedSecret>();
  for (const { value, name } of found.sort((a, b) => a.start - b.start)) {
    if (secrets.has(value) || PUBLIC_NAME.test(name)) continue;
    const unique = unusedName(name, names);
    names.add(unique);
    secrets.set(value, { name: unique, value });
  }
  return [...secrets.values()];
}

/** The keys that one edit of a text field brought in. Typing adds too little at a time to count as a paste. */
export function secretsPastedBetween(before: string, after: string): PastedSecret[] {
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let tail = 0;
  while (tail < before.length - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  if (after.length - start - tail < MIN_KEY_LENGTH) return [];
  return findPastedSecrets(after).filter(({ value }) => !before.includes(value));
}

/** Writes `$NAME` in place of each key, so a command around it still works. */
export function hidePastedSecrets(text: string, secrets: readonly PastedSecret[]): string {
  return [...secrets]
    .sort((a, b) => b.value.length - a.value.length)
    .reduce((hidden, { name, value }) => hidden.replaceAll(value, () => `$${name}`), text);
}

/** Tells keys apart without showing them. */
export function secretHint(value: string): string {
  return value.startsWith("-----BEGIN") ? "Private key" : `Ends in ${value.slice(-4)}`;
}

export function canSaveUnder(names: readonly string[]): boolean {
  return new Set(names).size === names.length && names.every((name) => ENV_VAR_NAME.test(name));
}
