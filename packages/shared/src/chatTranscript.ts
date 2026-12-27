export const TRANSCRIPT_TAIL_MESSAGES = 10;

const FAST_DEVICE_CLOCK_SLACK_MS = 60_000;

/**
 * An open chat follows two adjacent ranges: its newest rows as of `now`, and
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

export function transcriptRanges<P>({ parentId, tail, openedAt }: ReturnType<typeof transcriptOpenArgs<P>>) {
  return {
    history: { parentId, tail, before: openedAt },
    live: { parentId, since: openedAt },
  };
}

/**
 * The rows of both ranges, or undefined while one loads or when `shown` already
 * has them. A hook can so set its state during render without a loop.
 */
export function newTranscriptRows<R>(
  shown: R[] | undefined,
  history: R[] | undefined,
  live: R[] | undefined,
): R[] | undefined {
  if (!history || !live) return undefined;
  const rows = [...history, ...live];
  const same = shown?.length === rows.length && rows.every((row, index) => row === shown[index]);
  return same ? undefined : rows;
}

export interface TranscriptFeed<P, R> {
  args: ReturnType<typeof transcriptOpenArgs<P>>;
  rows: R[] | undefined;
}

/**
 * Takes in a new result. On a device clock over a minute fast, `openedAt` lies
 * in the server's future, so each new message pushes the oldest row out. The
 * feed then moves `openedAt` back to that row and keeps its rows until the
 * wider result arrives.
 */
export function nextTranscriptFeed<P, R extends { _creationTime: number }>(
  feed: TranscriptFeed<P, R>,
  rows: R[],
): TranscriptFeed<P, R> {
  const oldest = feed.rows?.[0]?._creationTime;
  const lostOldest =
    oldest !== undefined &&
    feed.args.openedAt > oldest &&
    rows[0] !== undefined &&
    rows[0]._creationTime > oldest;
  return lostOldest
    ? { args: { ...feed.args, openedAt: oldest }, rows: feed.rows }
    : { args: feed.args, rows };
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
