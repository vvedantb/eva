import { MENTION_CHIP_CHAR, type MentionChipKind } from "./mentionText";

/**
 * What a `#` entry points at. Mirrors the backend `DataMentionKind` union — a
 * new kind there fails to assign here until it is added.
 */
export type MentionKind = "document" | "session" | "project" | "quickTask";

/**
 * One picker row, as every `@`, `#` and `/` picker needs it. The chat
 * composers' `MentionItem` adds the provider logo and the person's avatar.
 */
export interface PickerItem<TId extends string = string> {
  id: TId;
  label: string;
  description?: string;
  badge?: string;
  kind?: MentionKind;
  numId?: number;
  repoLabel?: string;
}

/** The rows a surface's pickers list: `mentions` (people, Eva, data) and `skills`. */
export type PickerPools<TItem extends PickerItem = PickerItem> = {
  mentions: readonly TItem[];
  skills: readonly TItem[];
};

/**
 * The one trigger table, so the web and phone pickers cannot drift: each
 * chip kind's character, picker title and the rows it lists.
 */
export const MENTION_TRIGGERS = {
  at: { char: MENTION_CHIP_CHAR.at, title: "Mentions" },
  hash: { char: MENTION_CHIP_CHAR.hash, title: "Data" },
  slash: { char: MENTION_CHIP_CHAR.slash, title: "Skills" },
} as const satisfies Record<MentionChipKind, { char: string; title: string }>;

const TRIGGER_KINDS = ["at", "hash", "slash"] as const satisfies readonly MentionChipKind[];

/** The chip kind a picker row writes: `#` for data, `@` for people and Eva. */
export function mentionItemChipKind(item: Pick<PickerItem, "kind">): "at" | "hash" {
  return item.kind === undefined ? "at" : "hash";
}

/** The rows a trigger lists: people and Eva for `@`, data for `#`, skills for `/`. */
export function triggerPool<TItem extends PickerItem>(
  kind: MentionChipKind,
  pools: PickerPools<TItem>,
): readonly TItem[] {
  if (kind === "slash") return pools.skills;
  return pools.mentions.filter((item) => mentionItemChipKind(item) === kind);
}

/** The `@`, `#` or `/` the draft is typing, and the query after it. */
export interface MentionTrigger {
  kind: MentionChipKind;
  query: string;
  startIndex: number;
}

/** Where the last accepted picker item put its chip, and what it inserted. */
export interface InsertedToken {
  startIndex: number;
  token: string;
}

function isValidTrigger(value: string, triggerIndex: number): boolean {
  if (/\s/.test(value.slice(triggerIndex + 1))) return false;
  const charBefore = triggerIndex > 0 ? value[triggerIndex - 1] : "";
  return triggerIndex === 0 || (charBefore !== undefined && /\s/.test(charBefore));
}

/**
 * The last valid trigger in `value`, or null. A trigger opens only at the
 * start or after whitespace, so `abc#1`, a URL's `#` and `src/app` stay text.
 * `enabled` says which kinds have a picker on this surface.
 */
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

/** What opens a trigger on a surface even with no rows of its own. */
export interface TriggerExtras {
  hasEmptySkills?: boolean;
  searchesOtherRepos?: boolean;
}

/**
 * Which triggers open on a surface: a kind opens when it has rows. `/` also
 * opens when the surface has an empty state for no skills, and `#` when it
 * searches the user's other repos as they type. Gated on the *unfiltered*
 * lists, so a query that matches nothing shows "No matches" instead of
 * closing.
 */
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

/**
 * True when the trigger just found is nothing but the chip the last accept
 * inserted, still intact.
 *
 * A chip's own text is indistinguishable from an in-progress trigger — `/label`
 * with no whitespace after it — so whenever the trailing space that accepting
 * inserts goes missing, the picker reopens filtering by the chip's own label.
 * The space can go missing for reasons outside this module: a surface that
 * overrides `white-space` to a collapsing value lets the browser's editing
 * engine drop it on the next keystroke.
 *
 * Gated on the token still being present at that index, so backspacing into a
 * chip (a deliberate way to re-open the picker and pick something else) still
 * works — the value stops matching, and the trigger is honoured again.
 */
export function isInsertedTokenTrigger(
  value: string,
  triggerStartIndex: number,
  inserted: InsertedToken | null,
): boolean {
  if (inserted === null) return false;
  if (triggerStartIndex !== inserted.startIndex) return false;
  return value.startsWith(inserted.token, inserted.startIndex);
}

/**
 * Substring match against the label, description or other repo's name, or
 * the row's exact number (`#64`). A query can never contain whitespace — a space ends the
 * trigger — so one substring is enough.
 */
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

/**
 * The picker rows for a query: every match, an exact `#64` number match
 * first, the chat's own repo before other repos, then alphabetical. Not capped — callers need every doc/skill/person
 * available, not an alphabetical first-N subset.
 */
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

/**
 * Accepting a picker row: the trigger and its query become the visible chip
 * (`@Label` / `#Label` / `/Label`) and a space. Returns the new draft and the
 * chip, for `isInsertedTokenTrigger`.
 */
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

