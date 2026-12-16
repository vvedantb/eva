/** The token id charset (Convex ids), so plain markdown links never match. */
export const CONVEX_ID_PATTERN = /^[a-z0-9_]{16,40}$/;

/**
 * The three chip kinds a draft can hold, each with its own trigger character:
 * - `at`: `@` a person or Eva (and, in old messages, a doc or task).
 * - `hash`: `#` a doc, session, quick task or project.
 * - `slash`: `/` a skill or command.
 */
export type MentionChipKind = "at" | "hash" | "slash";

export const MENTION_CHIP_CHAR = {
  at: "@",
  hash: "#",
  slash: "/",
} as const satisfies Record<MentionChipKind, string>;

const CHIP_KIND_BY_CHAR: Record<string, MentionChipKind | undefined> = {
  "@": "at",
  "#": "hash",
  "/": "slash",
};

/** The chip kind a token's first character names, or null for plain text. */
export function chipKindOfToken(token: string): MentionChipKind | null {
  return CHIP_KIND_BY_CHAR[token.charAt(0)] ?? null;
}

const TOKEN_BODY = String.raw`\[([^\]]{1,200})\]\(([a-z0-9_]{16,40})\)`;

/** `@[Label](id)`: a person or Eva (and, in old messages, data). */
export const MENTION_TOKEN_REGEX = new RegExp(`@${TOKEN_BODY}`, "g");
/** `/[Label](id)`: a skill. */
export const SKILL_TOKEN_REGEX = new RegExp(`\\/${TOKEN_BODY}`, "g");
/** Any chip token: group 1 is the character, 2 the label, 3 the id. */
export const CHIP_TOKEN_REGEX = new RegExp(`([@#/])${TOKEN_BODY}`, "g");

export function formatChipToken(kind: MentionChipKind, label: string, id: string): string {
  return `${MENTION_CHIP_CHAR[kind]}[${label}](${id})`;
}

/**
 * True when the draft's last word starts with `@`, `#` or `/`: a chip is being
 * typed, so its picker owns the moment and hints (predictions, skill chips,
 * readiness) wait.
 */
export function endsInChipTrigger(text: string): boolean {
  const lastWord = text.trimEnd().split(/\s/).pop() ?? "";
  return chipKindOfToken(lastWord) !== null;
}

/** Each stored token → its visible chip text (`@Ada`, `#Spec`, `/review`). */
export function tokenizedToDisplayText(content: string): string {
  return content.replace(CHIP_TOKEN_REGEX, (_match, char: string, label: string) => `${char}${label}`);
}

/**
 * A chip's link in rendered markdown: `#mention:<kind>:<id>`. A hash keeps it
 * past link sanitising.
 */
export const MENTION_HREF_REGEX = /^#mention:(at|hash|slash):([a-z0-9_]{16,40})$/;

export function mentionChipHref(kind: MentionChipKind, id: string): string {
  return `#mention:${kind}:${id}`;
}

/** A chip link's kind and id, or null for any other link. */
export function parseMentionChipHref(href: string): { kind: MentionChipKind; id: string } | null {
  const match = MENTION_HREF_REGEX.exec(href);
  const kind = match?.[1];
  const id = match?.[2];
  if (!id || (kind !== "at" && kind !== "hash" && kind !== "slash")) return null;
  return { kind, id };
}

const CODE_SPAN_REGEX = /(```[\s\S]*?```|`[^`\n]*`)/;

/**
 * Stored markdown → the same markdown with each chip token as a link
 * `[Label](#mention:…)` a renderer can draw as a chip, as the web
 * `remarkMentionChips` marks them. Code is left as typed.
 */
export function mentionTokensToChipLinks(markdown: string): string {
  return markdown
    .split(CODE_SPAN_REGEX)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(CHIP_TOKEN_REGEX, (match, char: string, label: string, id: string) => {
            const kind = chipKindOfToken(char);
            return kind ? `[${label}](${mentionChipHref(kind, id)})` : match;
          }),
    )
    .join("");
}

/**
 * The chips of one draft: visible chip text (`@Ada`, `#Spec`, `/review`) → id.
 * The character is part of the key, so a label picked under one trigger never
 * tokenizes under another.
 */
export type ChipTokenMap = ReadonlyMap<string, string>;

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches each visible chip text. Sorted longest-first so a longer label wins
 * when one is a prefix of another.
 */
export function chipTokenPattern(tokens: Iterable<string>): RegExp {
  const sorted = [...tokens].sort((a, b) => b.length - a.length);
  return new RegExp(sorted.map(escapeRegExp).join("|"), "g");
}

/**
 * Display text → wire text: each chip text the map knows becomes its token.
 * What the web editor's `tokenize` and the phone composer send.
 */
export function tokenizeMentionText(text: string, tokenMap: ChipTokenMap): string {
  if (tokenMap.size === 0) return text;
  return text.replace(chipTokenPattern(tokenMap.keys()), (match) => {
    const id = tokenMap.get(match);
    const kind = chipKindOfToken(match);
    return id && kind ? formatChipToken(kind, match.slice(1), id) : match;
  });
}

/**
 * Stored tokenized text → the display text and the chip map an editor needs
 * to send the same tokens again (drafts, stash restore).
 */
export function tokenizedToEditable(content: string): { displayText: string; tokenMap: Map<string, string> } {
  const tokenMap = new Map<string, string>();
  for (const [, char, label, id] of content.matchAll(CHIP_TOKEN_REGEX)) {
    if (char !== undefined && label !== undefined && id !== undefined) tokenMap.set(`${char}${label}`, id);
  }
  return { displayText: tokenizedToDisplayText(content), tokenMap };
}

const SYSTEM_SKILL_TOKEN_PREFIX = "evasystemskill_";

export function systemSkillTokenId(name: string): string {
  return `${SYSTEM_SKILL_TOKEN_PREFIX}${name.replace(/-/g, "_")}`;
}

export function isSystemSkillTokenId(id: string): boolean {
  return id.startsWith(SYSTEM_SKILL_TOKEN_PREFIX);
}

const HARNESS_SKILL_TOKEN_PREFIX = "evabuiltinskill_";

export function harnessSkillTokenId(name: string): string {
  return `${HARNESS_SKILL_TOKEN_PREFIX}${name.replace(/-/g, "_")}`;
}

export function isHarnessSkillTokenId(id: string): boolean {
  return id.startsWith(HARNESS_SKILL_TOKEN_PREFIX);
}
