import {
  acceptMentionTrigger,
  enabledTriggers,
  filterMentionItems,
  findMentionTrigger,
  isInsertedTokenTrigger,
  triggerPool,
  type InsertedToken,
  type MentionTrigger,
  type PickerItem,
  type PickerPools,
  type TriggerExtras,
} from "./mentionPicker";
import { tokenizeMentionText, tokenizedToEditable, type ChipTokenMap } from "./mentionText";

/**
 * A plain-text draft with `@`, `#` and `/` picks: the visible text (`@Ada`),
 * the chip text → id map that `tokenize` turns into `@[Ada](id)`, the chip the
 * last pick inserted, and whether the person closed the picker (Esc).
 *
 * For inputs that cannot draw chips: the phone composer and the preview
 * comment cards (web and the injected direct-link script).
 */
export type MentionDraft = {
  text: string;
  tokenMap: ChipTokenMap;
  inserted: InsertedToken | null;
  dismissed: boolean;
};

export const EMPTY_MENTION_DRAFT: MentionDraft = {
  text: "",
  tokenMap: new Map(),
  inserted: null,
  dismissed: false,
};

/** A stored or sent note back as a draft: its tokens become picks again. */
export function mentionDraftFromTokenized(tokenized: string): MentionDraft {
  if (tokenized === "") return EMPTY_MENTION_DRAFT;
  const { displayText, tokenMap } = tokenizedToEditable(tokenized);
  return { text: displayText, tokenMap, inserted: null, dismissed: false };
}

/** The open picker: the trigger the draft is typing and the rows it lists. */
export type MentionDraftMenu<TItem extends PickerItem = PickerItem> = {
  trigger: MentionTrigger;
  rows: TItem[];
  hasAny: boolean;
};

/** The picker the draft opens, or null when it types no trigger or Esc closed it. */
export function mentionDraftMenu<TItem extends PickerItem>(
  draft: MentionDraft,
  pools: PickerPools<TItem>,
  extras: TriggerExtras = {},
): MentionDraftMenu<TItem> | null {
  if (draft.dismissed) return null;
  const found = findMentionTrigger(draft.text, enabledTriggers(pools, extras));
  if (!found || isInsertedTokenTrigger(draft.text, found.startIndex, draft.inserted)) return null;
  const pool = triggerPool(found.kind, pools);
  return { trigger: found, rows: filterMentionItems(pool, found.query), hasAny: pool.length > 0 };
}

/** Accepting a picker row: its chip text and a space replace the trigger. */
export function pickMention(draft: MentionDraft, trigger: MentionTrigger, item: PickerItem): MentionDraft {
  const accepted = acceptMentionTrigger(draft.text, trigger, item.label);
  return {
    text: accepted.value,
    inserted: accepted.inserted,
    dismissed: false,
    tokenMap: new Map(draft.tokenMap).set(accepted.inserted.token, item.id),
  };
}

/** The person typed: the new text, and the last chip only while it is still intact. */
export function editMentionDraft(draft: MentionDraft, text: string): MentionDraft {
  if (text === "") return EMPTY_MENTION_DRAFT;
  const inserted =
    draft.inserted && text.startsWith(draft.inserted.token, draft.inserted.startIndex) ? draft.inserted : null;
  return { ...draft, text, inserted, dismissed: false };
}

/** Esc: the picker closes until the person types again. */
export function dismissMentionDraft(draft: MentionDraft): MentionDraft {
  return { ...draft, dismissed: true };
}

/** The wire text the server stores: each picked chip as its token. */
export function tokenizeMentionDraft(draft: MentionDraft): string {
  return tokenizeMentionText(draft.text, draft.tokenMap);
}
