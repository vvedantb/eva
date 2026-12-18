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

export function mentionDraftFromTokenized(tokenized: string): MentionDraft {
  if (tokenized === "") return EMPTY_MENTION_DRAFT;
  const { displayText, tokenMap } = tokenizedToEditable(tokenized);
  return { text: displayText, tokenMap, inserted: null, dismissed: false };
}

export type MentionDraftMenu<TItem extends PickerItem = PickerItem> = {
  trigger: MentionTrigger;
  rows: TItem[];
  hasAny: boolean;
};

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

export function pickMention(draft: MentionDraft, trigger: MentionTrigger, item: PickerItem): MentionDraft {
  const accepted = acceptMentionTrigger(draft.text, trigger, item.label);
  return {
    text: accepted.value,
    inserted: accepted.inserted,
    dismissed: false,
    tokenMap: new Map(draft.tokenMap).set(accepted.inserted.token, item.id),
  };
}

export function editMentionDraft(draft: MentionDraft, text: string): MentionDraft {
  if (text === "") return EMPTY_MENTION_DRAFT;
  const inserted =
    draft.inserted && text.startsWith(draft.inserted.token, draft.inserted.startIndex) ? draft.inserted : null;
  return { ...draft, text, inserted, dismissed: false };
}

export function dismissMentionDraft(draft: MentionDraft): MentionDraft {
  return { ...draft, dismissed: true };
}

export function tokenizeMentionDraft(draft: MentionDraft): string {
  return tokenizeMentionText(draft.text, draft.tokenMap);
}
