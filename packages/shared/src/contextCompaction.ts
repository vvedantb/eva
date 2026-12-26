import type { ActivityLogStep } from "./activityTrace";

export const CONTEXT_COMPACTED_LABEL = "Context compacted";

function shortTokens(count: number): string {
  if (count >= 1e6) return `${Number((count / 1e6).toFixed(1))}M`;
  if (count >= 1e3) return `${Number((count / 1e3).toFixed(1))}k`;
  return String(count);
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
