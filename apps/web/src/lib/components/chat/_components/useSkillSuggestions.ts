import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "@eva/backend";
import type { SlashItem } from "@/lib/components/mentions";
import {
  pickSkillSuggestions,
  shouldSuggestFor,
  SUGGEST_IDLE_MS,
  type SkillSuggestionResponse,
} from "@eva/shared/skillSuggestions";
import { useIdleCallback } from "@vvedantb/ui";

export function useSkillSuggestions(skillItems: ReadonlyArray<SlashItem>): {
  noteDraft: (text: string) => void;
  chips: SlashItem[];
  dismiss: (id: string) => void;
} {
  const enabled =
    useQuery(api.auth.getExperimentalFlags)?.skillSuggestions ?? false;
  const suggest = useAction(api.skillSuggestions.suggest);
  const [evaluated, setEvaluated] = useState<{
    forText: string;
    response: SkillSuggestionResponse;
  } | null>(null);
  const [latestText, setLatestText] = useState("");
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const schedule = useIdleCallback(SUGGEST_IDLE_MS, (text: string) => {
    if (skillItems.length === 0) return;
    void suggest({
      text,
      candidates: skillItems.map((item) => ({
        id: item.id,
        label: item.label,
        description: item.description ?? "",
      })),
    })
      .then((response) => setEvaluated({ forText: text, response }))
      .catch(() => {});
  });

  const noteDraft = (text: string) => {
    if (!enabled) return;
    setLatestText(text);
    if (!shouldSuggestFor(text)) return;
    schedule(text);
  };

  const chips = enabled
    ? pickSkillSuggestions(
        evaluated && evaluated.forText === latestText
          ? evaluated.response
          : null,
        { text: latestText, skillItems, dismissed },
      )
    : [];

  const dismiss = (id: string) => {
    setDismissed((prev) => new Set(prev).add(id));
  };

  return { noteDraft, chips, dismiss };
}
