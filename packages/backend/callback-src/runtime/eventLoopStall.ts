export const EVENT_LOOP_STALL_LOG_MS = 30_000;

export function measureTickStallMs(input: {
  previousTickAt: number;
  now: number;
  intervalMs: number;
  toleranceMs: number;
}): number {
  const lateBy = input.now - input.previousTickAt - input.intervalMs;
  return lateBy > input.toleranceMs ? lateBy : 0;
}
