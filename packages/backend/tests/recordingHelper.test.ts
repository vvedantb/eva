import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, expect, test } from "bun:test";
import { RECORDING_HELPER_SCRIPT } from "../callback-src/runtime/recordingHelper";
import { parseRecordingChapters } from "../callback-src/runtime/recordingChapters";

const DIR = mkdtempSync(join(tmpdir(), "eva-record-"));
const HELPER = join(DIR, "eva-record");
const VIDEO = join(DIR, "delete-item.webm");
const FAKE_BROWSER = `#!/usr/bin/env bash
[ "$1" = wait ] && [ "$5" = missing ] && exit 1
exit 0
`;

writeFileSync(HELPER, RECORDING_HELPER_SCRIPT);
writeFileSync(join(DIR, "agent-browser"), FAKE_BROWSER);
chmodSync(HELPER, 0o755);
chmodSync(join(DIR, "agent-browser"), 0o755);

function record(...args: string[]): number {
  return Bun.spawnSync([HELPER, ...args], {
    env: {
      ...process.env,
      PATH: `${DIR}:${process.env.PATH}`,
      EVA_RECORD_STATE: join(DIR, "state"),
    },
  }).exitCode;
}

const chapters = () =>
  parseRecordingChapters(readFileSync(join(DIR, "delete-item.chapters.jsonl"), "utf8"));

beforeEach(() => {
  record("stop");
});

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

test("a check is marked from what the page shows, and a failed one tells the agent", () => {
  expect(record("start", VIDEO)).toBe(0);
  expect(record("step", `Open the "Delete" menu`)).toBe(0);
  expect(record("check", "The warning shows", "--text", "Delete this item?")).toBe(0);
  expect(record("check", "The item is gone", "--text", "missing")).toBe(1);
  expect(record("stop")).toBe(0);

  expect(chapters()).toEqual([
    { at: expect.any(Number), title: `Open the "Delete" menu` },
    { at: expect.any(Number), title: "The warning shows", result: "passed" },
    { at: expect.any(Number), title: "The item is gone", result: "failed" },
  ]);
});

test("a check that looks at nothing gets no mark", () => {
  record("start", VIDEO);
  record("step", "Open the menu");
  expect(record("check", "It works")).toBe(2);
  expect(record("check", "It works", "2000")).toBe(2);
  expect(chapters()).toHaveLength(1);
});

test("a new take drops the old chapters, and none can be added after the stop", () => {
  record("start", VIDEO);
  record("step", "First take");
  record("start", VIDEO);
  record("step", "Second take");
  record("stop");
  expect(record("step", "Too late")).toBe(2);
  expect(chapters().map(({ title }) => title)).toEqual(["Second take"]);
});
