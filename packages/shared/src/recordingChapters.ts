/** Where Eva puts the recording helper in a sandbox. The eva-capture skill names it. */
export const RECORDING_HELPER_PATH = "/tmp/eva-record";

/** Seconds of the video between which nothing changes on screen. */
export type StillPart = { from: number; to: number };

/** A named step in a recording. `result` is set only when a check ran on the page. */
export type RecordingChapter = {
  at: number;
  title: string;
  result?: "passed" | "failed";
  still?: StillPart[];
};

const SEEK_ROUNDING_SECONDS = 0.05;

/** The chapter on screen at `time`, or -1 before the first one. Chapters are in time order. */
export function activeChapterIndex(
  chapters: readonly RecordingChapter[],
  time: number,
): number {
  return (
    chapters.filter((chapter) => chapter.at <= time + SEEK_ROUNDING_SECONDS).length - 1
  );
}

export const STILL_PLAYBACK_RATE = 4;
const SECONDS_BEFORE_SPEED_UP = 1;
const SECONDS_BEFORE_CHANGE = 0.5;

/**
 * How fast to play at `time`. A still part first stays at normal speed, so the
 * viewer can read it, and slows down again just before the next change.
 */
export function playbackRateAt(
  chapters: readonly RecordingChapter[],
  time: number,
): number {
  const still = chapters[activeChapterIndex(chapters, time)]?.still ?? [];
  const fast = still.some(
    ({ from, to }) =>
      time >= from + SECONDS_BEFORE_SPEED_UP && time < to - SECONDS_BEFORE_CHANGE,
  );
  return fast ? STILL_PLAYBACK_RATE : 1;
}

/** The timeline cut at each chapter: how wide each part is, and how much of it has played. */
export function timelineSegments(
  chapters: readonly RecordingChapter[],
  duration: number,
  time: number,
): Array<{ start: number; seconds: number; played: number }> {
  if (!(duration > 0)) return [];
  const cuts = chapters.map(({ at }) => at).filter((at) => at > 0 && at < duration);
  const starts = [...new Set([0, ...cuts])];
  return starts.map((start, index) => {
    const seconds = (starts[index + 1] ?? duration) - start;
    return {
      start,
      seconds,
      played: Math.min(Math.max((time - start) / seconds, 0), 1),
    };
  });
}

/** "2 passed", "1 failed, 2 passed", or null when the recording has no checks. */
export function chapterTally(
  chapters: readonly RecordingChapter[],
): { label: string; failed: boolean } | null {
  const count = (result: RecordingChapter["result"]) =>
    chapters.filter((chapter) => chapter.result === result).length;
  const failed = count("failed");
  const passed = count("passed");
  const label = [failed > 0 ? `${failed} failed` : "", passed > 0 ? `${passed} passed` : ""]
    .filter(Boolean)
    .join(", ");
  return label ? { label, failed: failed > 0 } : null;
}

/** 0:05, 12:40. */
export function formatPlayerTime(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
