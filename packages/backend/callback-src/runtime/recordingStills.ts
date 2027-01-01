import { execFile } from "child_process";
import { promisify } from "util";
import type { RecordingChapter, StillPart } from "@eva/shared/recordingChapters";
import { log } from "../utils.js";

const SAMPLE_SECONDS = 0.2;
const MIN_STILL_SECONDS = 3;
const MEDIAN_RADIUS = 1;
const CHANGED_PIXEL = 10;
const FFMPEG_TIMEOUT_MS = 30_000;
const FILTERS = [
  `fps=${1 / SAMPLE_SECONDS}`,
  "scale='min(480,iw)':-1:flags=area",
  "format=gray",
  `tmedian=radius=${MEDIAN_RADIUS}`,
  `setpts=PTS+${MEDIAN_RADIUS * SAMPLE_SECONDS}/TB`,
  "tblend=all_mode=difference",
  "signalstats",
  "metadata=print:key=lavfi.signalstats.YMAX:file=-",
].join(",");

export function parseStillParts(output: string): StillPart[] {
  const samples = [
    ...output.matchAll(/pts_time:([\d.]+)\s+lavfi\.signalstats\.YMAX=(\d+)/g),
  ].map(([, time, difference]) => ({
    time: Number(time),
    changed: Number(difference) >= CHANGED_PIXEL,
  }));
  const end = samples.at(-1)?.time ?? 0;
  const changes = samples.filter(({ changed }) => changed).map(({ time }) => time);
  return [0, ...changes].flatMap((from, index) => {
    const next = changes[index];
    const to = next === undefined ? end : Number((next - SAMPLE_SECONDS).toFixed(1));
    return to - from > MIN_STILL_SECONDS ? [{ from, to }] : [];
  });
}

/** Gives each chapter the parts of it in which nothing changes on screen. */
export function withStillParts(
  chapters: readonly RecordingChapter[],
  stills: readonly StillPart[],
): RecordingChapter[] {
  return chapters.map((chapter, index) => {
    const end = chapters[index + 1]?.at ?? Infinity;
    const still = stills
      .map(({ from, to }) => ({ from: Math.max(from, chapter.at), to: Math.min(to, end) }))
      .filter(({ from, to }) => to - from > MIN_STILL_SECONDS);
    return still.length > 0 ? { ...chapter, still } : chapter;
  });
}

/**
 * The parts of a video in which nothing changes on screen. It compares the brightest
 * changed pixel between samples: noise measures 7 or less, a slow fade 12, a changed
 * digit or a ticked checkbox 20 or more. ffmpeg's own `freezedetect` misses those,
 * because it averages over the whole frame.
 *
 * The median of three samples drops what is back by the next sample, such as a blinking
 * icon or the noise of a video key frame. A spinner or a text cursor is still a change.
 *
 * A recording that ffmpeg cannot read has no still parts, so it plays at normal speed.
 */
export async function findStillParts(videoPath: string): Promise<StillPart[]> {
  try {
    const { stdout } = await promisify(execFile)(
      "ffmpeg",
      ["-loglevel", "error", "-i", videoPath, "-vf", FILTERS, "-f", "null", "-"],
      { timeout: FFMPEG_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024 },
    );
    return parseStillParts(stdout);
  } catch (err) {
    log(`[recording-stills] skipped: ${String(err).slice(0, 200)}`);
    return [];
  }
}
