import { MENTION_CHIP_CHAR, type MentionChipKind } from "./mentionText";

export type MentionKind = "document" | "session" | "project" | "quickTask";

export interface PickerItem<TId extends string = string> {
  id: TId;
  label: string;
  description?: string;
  badge?: string;
  kind?: MentionKind;
  numId?: number;
  repoLabel?: string;
}

export type PickerPools<TItem extends PickerItem = PickerItem> = {
  mentions: readonly TItem[];
  skills: readonly TItem[];
};

export const MENTION_TRIGGERS = {
  at: { char: MENTION_CHIP_CHAR.at, title: "Mentions" },
  hash: { char: MENTION_CHIP_CHAR.hash, title: "Data" },
  slash: { char: MENTION_CHIP_CHAR.slash, title: "Skills" },
} as const satisfies Record<MentionChipKind, { char: string; title: string }>;

const TRIGGER_KINDS = ["at", "hash", "slash"] as const satisfies readonly MentionChipKind[];

export function mentionItemChipKind(item: Pick<PickerItem, "kind">): "at" | "hash" {
  return item.kind === undefined ? "at" : "hash";
}

export function triggerPool<TItem extends PickerItem>(
  kind: MentionChipKind,
  pools: PickerPools<TItem>,
): readonly TItem[] {
  if (kind === "slash") return pools.skills;
  return pools.mentions.filter((item) => mentionItemChipKind(item) === kind);
}

export interface MentionTrigger {
  kind: MentionChipKind;
  query: string;
  startIndex: number;
}

export interface InsertedToken {
  startIndex: number;
  token: string;
}

function isValidTrigger(value: string, triggerIndex: number): boolean {
  if (/\s/.test(value.slice(triggerIndex + 1))) return false;
  const charBefore = triggerIndex > 0 ? value[triggerIndex - 1] : "";
  return triggerIndex === 0 || (charBefore !== undefined && /\s/.test(charBefore));
}

export function findMentionTrigger(
  value: string,
  enabled: Readonly<Record<MentionChipKind, boolean>>,
): MentionTrigger | null {
  let active: { kind: MentionChipKind; index: number } | null = null;
  for (const kind of TRIGGER_KINDS) {
    if (!enabled[kind]) continue;
    const index = value.lastIndexOf(MENTION_TRIGGERS[kind].char);
    if (index === -1 || !isValidTrigger(value, index)) continue;
    if (active === null || index >= active.index) active = { kind, index };
  }
  if (active === null) return null;
  return { kind: active.kind, query: value.slice(active.index + 1), startIndex: active.index };
}

export interface TriggerExtras {
  hasEmptySkills?: boolean;
  searchesOtherRepos?: boolean;
}

export function enabledTriggers(
  pools: PickerPools,
  extras: TriggerExtras = {},
): Record<MentionChipKind, boolean> {
  return {
    at: triggerPool("at", pools).length > 0,
    hash: triggerPool("hash", pools).length > 0 || extras.searchesOtherRepos === true,
    slash: pools.skills.length > 0 || extras.hasEmptySkills === true,
  };
}

export function isInsertedTokenTrigger(
  value: string,
  triggerStartIndex: number,
  inserted: InsertedToken | null,
): boolean {
  if (inserted === null) return false;
  if (triggerStartIndex !== inserted.startIndex) return false;
  return value.startsWith(inserted.token, inserted.startIndex);
}

export function matchesMentionQuery(
  item: Pick<PickerItem, "label" | "description" | "numId" | "repoLabel">,
  query: string,
): boolean {
  const needle = query.toLowerCase();
  if (needle.length === 0) return true;
  if (item.numId !== undefined && String(item.numId) === needle) return true;
  return `${item.label} ${item.description ?? ""} ${item.repoLabel ?? ""}`.toLowerCase().includes(needle);
}

function numberRank(item: Pick<PickerItem, "kind" | "numId">, query: string): number {
  if (!/^\d+$/.test(query) || item.numId === undefined || String(item.numId) !== query) return 2;
  return item.kind === "quickTask" || item.kind === "session" ? 0 : 1;
}

function otherRepoRank(item: Pick<PickerItem, "repoLabel">): number {
  return item.repoLabel === undefined ? 0 : 1;
}

export function filterMentionItems<TItem extends PickerItem>(
  items: readonly TItem[],
  query: string,
  matches: (item: TItem, query: string) => boolean = matchesMentionQuery,
): TItem[] {
  return items
    .filter((item) => matches(item, query))
    .sort(
      (a, b) =>
        numberRank(a, query) - numberRank(b, query) ||
        otherRepoRank(a) - otherRepoRank(b) ||
        a.label.localeCompare(b.label),
    );
}

export function acceptMentionTrigger(
  value: string,
  trigger: MentionTrigger,
  label: string,
): { value: string; inserted: InsertedToken } {
  const token = `${MENTION_TRIGGERS[trigger.kind].char}${label}`;
  const before = value.slice(0, trigger.startIndex);
  const after = value.slice(trigger.startIndex + trigger.query.length + 1);
  return { value: `${before}${token} ${after}`, inserted: { startIndex: trigger.startIndex, token } };
}

