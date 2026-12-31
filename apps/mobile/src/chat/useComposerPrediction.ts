import { api } from "@eva/backend";
import { useAction, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
// oxlint-disable-next-line no-restricted-imports -- Async I/O on a change of the last message, as the web hook.
import { useEffect, useState } from "react";

const ACCEPT_KEYS = new Set([" ", "\u3000"]);

export function acceptPredictionOnSpace(next: string, prediction: string | null): string {
  return prediction !== null && ACCEPT_KEYS.has(next) ? prediction : next;
}

export function useComposerPrediction(
  value: string,
  target: { parentId: FunctionArgs<typeof api.textGen.predictNextMessage>["parentId"]; lastMessageId: string } | undefined,
): string | null {
  const enabled = useQuery(api.auth.getExperimentalFlags, {})?.composerPredictions === true;
  const predict = useAction(api.textGen.predictNextMessage);
  const [result, setResult] = useState<{ forMessageId: string; text: string } | null>(null);
  const parentId = enabled ? target?.parentId : undefined;
  const messageId = target?.lastMessageId;
  const isEmpty = value === "";
  const alreadyHave = result?.forMessageId === messageId;
  /* oxlint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (!parentId || !messageId || !isEmpty || alreadyHave) return;
    predict({ parentId })
      .then((text) => setResult({ forMessageId: messageId, text }))
      .catch(() => setResult({ forMessageId: messageId, text: "" }));
  }, [parentId, messageId, isEmpty, alreadyHave, predict]);
  /* oxlint-enable no-effect/no-event-handler */
  if (!parentId || !isEmpty || result === null || result.forMessageId !== messageId || result.text === "") return null;
  return result.text;
}
