import type { ActivityLogStep } from "./activityTrace";
import { formatTokens } from "./usageFormat";

export const CONTEXT_COMPACTED_LABEL = "Context compacted";

function shortTokens(count: number): string {
  return formatTokens(count).replace(".0", "");
}

export function compactionTokenChange(before: number, after: number): string {
  return `${shortTokens(before)} → ${shortTokens(after)}`;
}

export function isCompactionStep(step: {
  type?: string;
  label?: unknown;
  parentToolUseId?: string | null;
}): boolean {
  return step.type === "notice" && step.label === CONTEXT_COMPACTED_LABEL && !step.parentToolUseId;
}

export function compactionLines(steps: readonly ActivityLogStep[]): string[] {
  return steps
    .filter(isCompactionStep)
    .map((step) => (step.detail ? `${step.label} ${step.detail}` : step.label));
}
