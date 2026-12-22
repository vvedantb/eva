export const READINESS_LEVELS = [
  "too vague to start",
  "needs one clarification before starting",
  "clear enough to start",
  "fully specified with acceptance criteria",
] as const;

export const READINESS_SIGNALS = ["target", "expected", "current"] as const;

export type ReadinessSignal = (typeof READINESS_SIGNALS)[number];

export const READINESS_SIGNAL_QUESTIONS: Record<ReadinessSignal, string> = {
  target:
    "Does the description say where the change goes — a page, feature, file, component or API?",
  expected: "Does it state the expected outcome or behaviour after the change?",
  current:
    "Does it say what is wrong or missing today, or why the change is needed?",
};

export const MISSING_SIGNAL_THRESHOLD = 0.5;

export function readinessScore(levelIndex: number): number {
  const top = READINESS_LEVELS.length - 1;
  const clamped = Math.min(Math.max(levelIndex, 0), top);
  return clamped / top;
}

export function missingSignals(
  probabilities: Record<ReadinessSignal, number | null>,
  threshold = MISSING_SIGNAL_THRESHOLD,
): ReadinessSignal[] {
  return READINESS_SIGNALS.filter((signal) => {
    const probability = probabilities[signal];
    return probability !== null && probability < threshold;
  });
}
