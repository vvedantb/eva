import { api } from "@eva/backend";
import type { MentionItem } from "@eva/shared";
import {
  pickSkillSuggestions,
  shouldSuggestFor,
  SUGGEST_IDLE_MS,
  type SkillSuggestionResponse,
} from "@eva/shared/skillSuggestions";
import { useAction, useQuery } from "convex/react";
import { useState } from "react";

function idleTimer(ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const schedule = (run: () => void) => {
    cancel();
    timer = setTimeout(() => {
      timer = null;
      run();
    }, ms);
  };
  return { schedule, cancel };
}

export function useSkillSuggestions(skills: readonly MentionItem[], text: string) {
  const enabled = useQuery(api.auth.getExperimentalFlags, {})?.skillSuggestions === true;
  const suggest = useAction(api.skillSuggestions.suggest);
  const [{ schedule, cancel }] = useState(() => idleTimer(SUGGEST_IDLE_MS));
  const [evaluated, setEvaluated] = useState<{ forText: string; response: SkillSuggestionResponse } | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());

  const noteDraft = (next: string) => {
    if (!enabled || skills.length === 0 || !shouldSuggestFor(next)) {
      cancel();
      return;
    }
    schedule(() => {
      suggest({
        text: next,
        candidates: skills.map((item) => ({ id: item.id, label: item.label, description: item.description ?? "" })),
      })
        .then((response) => setEvaluated({ forText: next, response }))
        .catch(() => undefined);
    });
  };

  return {
    noteDraft,
    chips: enabled
      ? pickSkillSuggestions(evaluated?.forText === text ? evaluated.response : null, { text, skillItems: skills, dismissed })
      : [],
    dismiss: (id: string) => setDismissed((current) => new Set(current).add(id)),
  };
}
