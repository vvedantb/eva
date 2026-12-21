import { prStateTone, type PrState, type PrStateTone } from "@eva/shared";

const PR_STATE_TONE_CLASS: Record<PrStateTone, string> = {
  success: "text-success",
  codeReview: "text-status-code-review",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
};

export function prStateIconClass(state: PrState | undefined): string {
  return PR_STATE_TONE_CLASS[prStateTone(state)];
}
