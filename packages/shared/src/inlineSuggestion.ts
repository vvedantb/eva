import { api } from "@eva/backend";
import { useAction } from "convex/react";
import { endsInChipTrigger } from "./mentionText";
// oxlint-disable-next-line no-restricted-imports -- Async I/O after a typing pause, cancelled on the next keystroke.
import { useEffect, useState } from "react";

const PREDICTION_IDLE_MS = 500;
const PREDICTION_MIN_CHARS = 12;

/**
 * True when no completion should be requested for this draft: short drafts,
 * an `@`, `#` or `/` token being typed (its picker owns it), and text that already
 * ends a sentence.
 */
export function shouldSkipPrediction(value: string): boolean {
  if (value.trim().length < PREDICTION_MIN_CHARS) return true;
  if (endsInChipTrigger(value.split(/\s/).pop() ?? "")) return true;
  return /[.!?]\s*$/.test(value);
}

/** The completion as it joins the draft: the model returns a bare continuation, so the joining space is added here. */
export function ghostSuggestion(value: string, completion: string): string {
  return /\s$/.test(value) || /^\s/.test(completion) ? completion : ` ${completion}`;
}

/**
 * Waits for a typing pause, then asks for a completion. Returns a cancel
 * function that clears the timer; a late reply is dropped once cancelled.
 */
export function scheduleCompletion(
  value: string,
  complete: (value: string) => Promise<string | null | undefined>,
  onResult: (completion: string) => void,
  idleMs = PREDICTION_IDLE_MS,
): () => void {
  let cancelled = false;
  const timer = setTimeout(() => {
    complete(value)
      .then((completion) => {
        if (!cancelled && completion) onResult(completion);
      })
      .catch(console.error);
  }, idleMs);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

/**
 * What a chat composer is for, as the completion model reads it: an agent
 * message for the repo at `repoBasePath` (`repoBasePath`, "/owner/name"),
 * else a message to Manager Ave.
 */
export function chatCompletionContext(repoBasePath: string | undefined): string {
  return repoBasePath !== undefined
    ? `a message instructing an AI coding agent working on the repository ${repoBasePath.replace(/^\//, "")}`
    : "a message to Manager Ave, an assistant that runs and watches AI coding agents";
}

/** What a quick task description is for, as the completion model reads it. */
export function taskCompletionContext(repo: { owner: string; name: string }): string {
  return `the description of a coding task for the repository ${repo.owner}/${repo.name}`;
}

/** What a project brief is for, as the completion model reads it. */
export function projectCompletionContext(repo: { owner: string; name: string }): string {
  return `the brief of a coding project for the repository ${repo.owner}/${repo.name}`;
}

export interface InlineSuggestion {
  suggestion: string | undefined;
  dismiss: () => void;
}

/**
 * Inline AI completion for a prose field (web ghost text, phone chip): after
 * a typing pause, asks `textGen.completeText` to finish the current sentence
 * and returns the text to append. `contextHint` says what the field is for and
 * doubles as the switch: without it, no completions. A result shows only
 * while the value it was asked for is still the value, so a slow reply for an
 * older draft never shows, and accepting one hides it by changing the value.
 */
export function useInlineSuggestion(value: string, contextHint: string | undefined): InlineSuggestion {
  const completeText = useAction(api.textGen.completeText);
  const [result, setResult] = useState<{ forValue: string; text: string } | null>(null);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);

  const skip = contextHint === undefined || shouldSkipPrediction(value);
  const alreadyHave = result?.forValue === value;
  const dismissed = dismissedFor === value;

  useEffect(() => {
    if (skip || alreadyHave || dismissed || contextHint === undefined) return;
    return scheduleCompletion(
      value,
      (text) => completeText({ text, contextHint }),
      (text) => setResult({ forValue: value, text }),
    );
  }, [value, contextHint, skip, alreadyHave, dismissed, completeText]);

  const suggestion = !skip && !dismissed && result?.forValue === value ? ghostSuggestion(value, result.text) : undefined;

  return { suggestion, dismiss: () => setDismissedFor(value) };
}
