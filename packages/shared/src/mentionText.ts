export const CONVEX_ID_PATTERN = /^[a-z0-9_]{16,40}$/;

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

export function chipKindOfToken(token: string): MentionChipKind | null {
  return CHIP_KIND_BY_CHAR[token.charAt(0)] ?? null;
}

const TOKEN_BODY = String.raw`\[([^\]]{1,200})\]\(([a-z0-9_]{16,40})\)`;

export const MENTION_TOKEN_REGEX = new RegExp(`@${TOKEN_BODY}`, "g");
export const SKILL_TOKEN_REGEX = new RegExp(`\\/${TOKEN_BODY}`, "g");
export const CHIP_TOKEN_REGEX = new RegExp(`([@#/])${TOKEN_BODY}`, "g");

export function formatChipToken(kind: MentionChipKind, label: string, id: string): string {
  return `${MENTION_CHIP_CHAR[kind]}[${label}](${id})`;
}

export function endsInChipTrigger(text: string): boolean {
  const lastWord = text.trimEnd().split(/\s/).pop() ?? "";
  return chipKindOfToken(lastWord) !== null;
}

export function tokenizedToDisplayText(content: string): string {
  return content.replace(CHIP_TOKEN_REGEX, (_match, char: string, label: string) => `${char}${label}`);
}

export const MENTION_HREF_REGEX = /^#mention:(at|hash|slash):([a-z0-9_]{16,40})$/;

export function mentionChipHref(kind: MentionChipKind, id: string): string {
  return `#mention:${kind}:${id}`;
}

export function parseMentionChipHref(href: string): { kind: MentionChipKind; id: string } | null {
  const match = MENTION_HREF_REGEX.exec(href);
  const kind = match?.[1];
  const id = match?.[2];
  if (!id || (kind !== "at" && kind !== "hash" && kind !== "slash")) return null;
  return { kind, id };
}

const CODE_SPAN_REGEX = /(```[\s\S]*?```|`[^`\n]*`)/;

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

export type ChipTokenMap = ReadonlyMap<string, string>;

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function chipTokenPattern(tokens: Iterable<string>): RegExp {
  const sorted = [...tokens].sort((a, b) => b.length - a.length);
  return new RegExp(sorted.map(escapeRegExp).join("|"), "g");
}

export function tokenizeMentionText(text: string, tokenMap: ChipTokenMap): string {
  if (tokenMap.size === 0) return text;
  return text.replace(chipTokenPattern(tokenMap.keys()), (match) => {
    const id = tokenMap.get(match);
    const kind = chipKindOfToken(match);
    return id && kind ? formatChipToken(kind, match.slice(1), id) : match;
  });
}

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
