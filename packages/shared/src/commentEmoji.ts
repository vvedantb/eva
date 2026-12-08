import { api } from "@eva/backend";
import { useAction } from "convex/react";
import { useState } from "react";
import { QUICK_REACTIONS } from "./taskDetail";

/**
 * Reactions Jev picks for one comment (`emojiSuggestions.forComment`), padded
 * with the quick reactions to the same length: the quick reactions until asked,
 * `null` while the answer for this text is on its way. `request` asks once per
 * text; pass the text when it is not yet the hook's (asked in the event that
 * opens the row).
 */
export function useCommentEmoji(text: string): { emoji: readonly string[] | null; request: (forText?: string) => void } {
  const forComment = useAction(api.emojiSuggestions.forComment);
  const [answered, setAnswered] = useState<{ text: string; emoji: string[] } | null>(null);
  const [pendingFor, setPendingFor] = useState<string | null>(null);

  const request = (forText: string = text) => {
    if (answered?.text === forText || pendingFor === forText) return;
    setPendingFor(forText);
    void forComment({ text: forText })
      .then((picks) => setAnswered({ text: forText, emoji: picks }))
      .catch(() => setAnswered({ text: forText, emoji: [] }))
      .finally(() => setPendingFor(null));
  };

  if (answered?.text !== text) {
    return { emoji: pendingFor === text ? null : QUICK_REACTIONS, request };
  }
  const padded = [...answered.emoji];
  for (const emoji of QUICK_REACTIONS) {
    if (padded.length >= QUICK_REACTIONS.length) break;
    if (!padded.includes(emoji)) padded.push(emoji);
  }
  return { emoji: padded, request };
}
