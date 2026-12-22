const READINESS_HINTS = {
  target: "where the change goes",
  expected: "what should happen",
  current: "what is wrong today",
} as const;

export type ReadinessSignal = keyof typeof READINESS_HINTS;

export interface DraftReadiness {
  score: number;
  missing: ReadinessSignal[];
}

export const READINESS_NUDGE_THRESHOLD = 0.5;

export function readinessHints(
  missing: ReadonlyArray<ReadinessSignal>,
): string[] {
  const seen = new Set<ReadinessSignal>();
  const hints: string[] = [];
  for (const signal of missing) {
    if (seen.has(signal)) continue;
    seen.add(signal);
    hints.push(READINESS_HINTS[signal]);
  }
  return hints;
}

export function shouldNudge(result: { score: number } | null): boolean {
  return result !== null && result.score < READINESS_NUDGE_THRESHOLD;
}
