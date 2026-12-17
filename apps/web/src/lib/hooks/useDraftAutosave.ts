import { useRef, type RefObject } from "react";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { api } from "@eva/backend";
import { useSingleFlight } from "@vvedantb/ui";
import { DRAFT_SAVE_DELAY_MS } from "@eva/shared";

interface DraftTokenizer {
  tokenize: (text: string) => string;
}

type DraftTarget = FunctionArgs<typeof api.drafts.set>["target"];

/**
 * Centralizes the draft write mechanic shared by every composer surface
 * (session chat, design chat, task comments, comment replies):
 *
 * - `save(rawValue)` tokenizes the editor value via the mention ref, then
 *   persists it `DRAFT_SAVE_DELAY_MS` after the last call, through a
 *   single-flight-wrapped `drafts.set`, so typing sends one write.
 * - `clear()` drops a pending save and writes empty content at once, which
 *   the mutation treats as "delete the row" — call it after a successful send.
 *
 * The read/seed counterpart lives in `tokenizedToEditable` / `useChatDraftSeed`.
 */
export function useDraftAutosave<T extends DraftTokenizer>(
  target: DraftTarget,
  mentionRef: RefObject<T | null>,
): { save: (rawValue: string) => void; clear: () => void } {
  const setDraft = useMutation(api.drafts.set);
  const saveDraft = useSingleFlight(setDraft);
  const pendingRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPending = (): void => {
    if (pendingRef.current !== null) clearTimeout(pendingRef.current);
    pendingRef.current = null;
  };

  const save = (rawValue: string): void => {
    const content = mentionRef.current?.tokenize(rawValue) ?? rawValue;
    cancelPending();
    pendingRef.current = setTimeout(() => {
      pendingRef.current = null;
      void saveDraft({ target, content });
    }, DRAFT_SAVE_DELAY_MS);
  };

  const clear = (): void => {
    cancelPending();
    void saveDraft({ target, content: "" });
  };

  return { save, clear };
}
