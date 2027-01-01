import { expect, test } from "bun:test";
import { execFileSync } from "child_process";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { findStillParts, parseStillParts, withStillParts } from "../runtime/recordingStills";

const sampled = (differences: readonly number[]) =>
  differences
    .map(
      (difference, index) =>
        `frame:${index} pts:${index} pts_time:${Number(((index + 1) / 5).toFixed(1))}\n` +
        `lavfi.signalstats.YMAX=${difference}\n`,
    )
    .join("");

test("a part is still when only noise shows for more than 3 seconds", () => {
  const quiet = (samples: number) => Array<number>(samples).fill(7);
  expect(
    parseStillParts(sampled([...quiet(19), 20, ...quiet(10), 200, ...quiet(20)])),
  ).toEqual([
    { from: 0, to: 3.8 },
    { from: 6.2, to: 10.2 },
  ]);
  expect(parseStillParts("")).toEqual([]);
});

test("a still part is cut at each chapter, and short leftovers are dropped", () => {
  expect(
    withStillParts(
      [
        { at: 1, title: "Open the page" },
        { at: 6, title: "Wait", result: "passed" },
        { at: 8, title: "Done" },
      ],
      [{ from: 0, to: 12 }],
    ),
  ).toEqual([
    { at: 1, title: "Open the page", still: [{ from: 1, to: 6 }] },
    { at: 6, title: "Wait", result: "passed" },
    { at: 8, title: "Done", still: [{ from: 8, to: 12 }] },
  ]);
});

const box = (x: number, when: string) =>
  `drawbox=x=${x}:y=40:w=8:h=8:color=black:t=fill:enable='${when}'`;

async function stillPartsOf(filters: string): Promise<number[][]> {
  const dir = mkdtempSync(join(tmpdir(), "stills-"));
  const video = join(dir, "page.webm");
  try {
    const source = "-loglevel error -filter_threads 1 -f lavfi -i color=white:s=160x90:r=10:d=10".split(" ");
    const encoder = "-threads 1 -c:v libvpx -deadline realtime -cpu-used 8".split(" ");
    execFileSync("ffmpeg", [...source, "-vf", filters, ...encoder, video]);
    const parts = await findStillParts(video);
    return parts.map(({ from, to }) => [Math.round(from), Math.round(to)]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test.skipIf(Bun.which("ffmpeg") === null)(
  "in a real video, a small change ends a still part, a quick blink does not, and constant motion is never still",
  async () => {
    const changed = box(120, "gte(t,5)");
    const blink = box(40, "between(t,2.05,2.15)");
    const textCursor = box(80, "lt(mod(t,1),0.5)");
    const [page, typing] = await Promise.all([
      stillPartsOf(`${changed},${blink}`),
      stillPartsOf(`${changed},${textCursor}`),
    ]);
    expect(page).toEqual([
      [0, 5],
      [5, 10],
    ]);
    expect(typing).toEqual([]);
  },
  20_000,
);
