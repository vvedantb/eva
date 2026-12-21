import type { MentionItem } from "./mentionComposer";
import { endsInChipTrigger } from "./mentionText";

export const SUGGEST_IDLE_MS = 700;
const SUGGEST_MIN_CHARS = 16;
export const SUGGEST_MIN_PROBABILITY = 0.15;
export const SUGGEST_MIN_NEEDS_SKILL = 0.5;
export const SUGGEST_MAX_CHIPS = 3;

export interface SkillSuggestionResponse {
  needsSkill: number;
  suggestions: { id: string; probability: number }[];
}

export function shouldSuggestFor(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < SUGGEST_MIN_CHARS) return false;
  return !endsInChipTrigger(trimmed);
}

export function pickSkillSuggestions(
  response: SkillSuggestionResponse | null,
  ctx: {
    text: string;
    skillItems: ReadonlyArray<MentionItem>;
    dismissed: ReadonlySet<string>;
  },
): MentionItem[] {
  if (response === null) return [];
  if (response.needsSkill < SUGGEST_MIN_NEEDS_SKILL) return [];
  const lowerText = ctx.text.toLowerCase();
  const picked: MentionItem[] = [];
  for (const suggestion of response.suggestions) {
    if (picked.length >= SUGGEST_MAX_CHIPS) break;
    if (suggestion.probability < SUGGEST_MIN_PROBABILITY) continue;
    if (ctx.dismissed.has(suggestion.id)) continue;
    const item = ctx.skillItems.find((skill) => skill.id === suggestion.id);
    if (!item) continue;
    if (lowerText.includes(`/${item.label.toLowerCase()}`)) continue;
    picked.push(item);
  }
  return picked;
}
