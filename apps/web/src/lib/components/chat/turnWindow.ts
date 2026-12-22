export const TRANSCRIPT_TURN_WINDOW = 25;

export function findTurnWindowStart(
  messages: ReadonlyArray<{ role: string; isSystemAlert?: boolean }>,
  turns: number,
  endIndex: number = messages.length,
): number {
  let seen = 0;
  let start = 0;
  for (let i = endIndex - 1; i >= 0; i--) {
    const message = messages[i];
    if (message?.role !== "user" || message.isSystemAlert) continue;
    if (seen === turns) return start;
    seen++;
    start = i;
  }
  return 0;
}
