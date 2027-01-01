import { expect, test } from "bun:test";
import {
  activeChapterIndex,
  chapterTally,
  formatPlayerTime,
  playbackRateAt,
  timelineSegments,
  type RecordingChapter,
} from "./recordingChapters";

const chapters: RecordingChapter[] = [
  { at: 1, title: "Open the menu" },
  { at: 4, title: "The warning shows", result: "passed" },
  { at: 7, title: "The item is gone", result: "failed" },
];

test("the active chapter is the last one reached, also when a seek lands just short", () => {
  expect(activeChapterIndex(chapters, 0.5)).toBe(-1);
  expect(activeChapterIndex(chapters, 3.97)).toBe(1);
  expect(activeChapterIndex(chapters, 60)).toBe(2);
});

test("a still part plays fast, but not at its start or just before the next change", () => {
  const recording: RecordingChapter[] = [
    { at: 0, title: "Wait for the page", still: [{ from: 2, to: 8 }] },
    { at: 8, title: "The page shows" },
  ];
  const rates = [1, 2.5, 3, 7.4, 7.5, 8, 9].map((time) => playbackRateAt(recording, time));
  expect(rates).toEqual([1, 1, 4, 4, 1, 1, 1]);
  expect(playbackRateAt([], 5)).toBe(1);
});

test("the timeline is cut at each chapter and covers the whole video", () => {
  expect(timelineSegments(chapters, 10, 5.5)).toEqual([
    { start: 0, seconds: 1, played: 1 },
    { start: 1, seconds: 3, played: 1 },
    { start: 4, seconds: 3, played: 0.5 },
    { start: 7, seconds: 3, played: 0 },
  ]);
  expect(timelineSegments([{ at: 0, title: "Start" }, { at: 12, title: "Past the end" }], 10, 0)).toEqual([
    { start: 0, seconds: 10, played: 0 },
  ]);
  expect(timelineSegments(chapters, 0, 0)).toEqual([]);
});

test("failures come first in the tally, and steps alone have none", () => {
  expect(chapterTally(chapters)).toEqual({ label: "1 failed, 1 passed", failed: true });
  expect(chapterTally(chapters.slice(0, 2))).toEqual({ label: "1 passed", failed: false });
  expect(chapterTally(chapters.slice(0, 1))).toBeNull();
});

test("player time reads as minutes and seconds", () => {
  expect(formatPlayerTime(65.9)).toBe("1:05");
  expect(formatPlayerTime(Number.NaN)).toBe("0:00");
});
