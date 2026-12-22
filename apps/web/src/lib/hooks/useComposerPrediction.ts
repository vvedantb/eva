import { useEffect, useState } from "react";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import type { ChatParentId } from "@/lib/components/chat/chatBodyUtils";
import type { InlineSuggestion } from "@/lib/hooks/useInlineSuggestion";

export interface ComposerPredictionTarget {
  parentId: ChatParentId;
  lastMessageId: string;
}

export function useComposerPrediction(
  value: string,
  target: ComposerPredictionTarget | undefined,
): InlineSuggestion {
  const predict = useAction(api.textGen.predictNextMessage);
  const [result, setResult] = useState<{
    forMessageId: string;
    text: string;
  } | null>(null);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);

  const parentId = target?.parentId;
  const messageId = target?.lastMessageId;
  const isEmpty = value === "";
  const alreadyHave = result?.forMessageId === messageId;

  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (!parentId || !messageId || !isEmpty || alreadyHave) return;
    predict({ parentId })
      .then((text) => setResult({ forMessageId: messageId, text }))
      .catch(console.error);
  }, [parentId, messageId, isEmpty, alreadyHave, predict]);
  /* eslint-enable no-effect/no-event-handler */

  const suggestion =
    messageId !== undefined &&
    isEmpty &&
    dismissedFor !== messageId &&
    result?.forMessageId === messageId &&
    result.text
      ? result.text
      : undefined;

  return {
    suggestion,
    dismiss: () => setDismissedFor(messageId ?? null),
  };
}
