export const TRANSCRIPT_TAIL_MESSAGES = 10;

export function transcriptTailArgs<P>(parentId: P) {
  return { parentId, tail: TRANSCRIPT_TAIL_MESSAGES };
}

export function transcriptLiveArgs<P>(
  parentId: P,
  tail: ReadonlyArray<{ _creationTime: number }>,
) {
  const oldest = tail[0];
  const since =
    tail.length < TRANSCRIPT_TAIL_MESSAGES || oldest === undefined
      ? 0
      : oldest._creationTime;
  return { parentId, since };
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
