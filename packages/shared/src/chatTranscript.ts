export const TRANSCRIPT_TAIL_MESSAGES = 10;

const FAST_DEVICE_CLOCK_SLACK_MS = 60_000;

/**
 * The one subscription an open chat follows: its newest rows as of `now`, and
 * every row after them. Keep the result while the chat is open; new args are a
 * new subscription.
 */
export function transcriptOpenArgs<P>(parentId: P, now: number) {
  return {
    parentId,
    tail: TRANSCRIPT_TAIL_MESSAGES,
    openedAt: now - FAST_DEVICE_CLOCK_SLACK_MS,
  };
}

export const OLDER_TRANSCRIPT_FIRST_PAGE = 50;
export const OLDER_TRANSCRIPT_PAGED_STEPS = 4;

export function olderTranscriptArgs<P>(
  parentId: P,
  before: number,
  steps: number,
): { parentId: P; before: number; tail?: number } {
  if (steps > OLDER_TRANSCRIPT_PAGED_STEPS) return { parentId, before };
  return {
    parentId,
    before,
    tail: OLDER_TRANSCRIPT_FIRST_PAGE * 2 ** (steps - 1),
  };
}
