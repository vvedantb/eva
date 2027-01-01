import { describe, expect, test } from "bun:test";
import { assembleActivity, completedChunkIds } from "./streamingActivityHooks";

const live = {
  tail: '[{"n":3}]',
  currentContent: "Answer so far",
  pendingQuestion: undefined,
  chunkIds: ["a", "b"],
  contentChunkIds: [],
};

describe("assembleActivity", () => {
  test("waits for promoted pages and keeps their chunk order across edits", () => {
    const ids = ["first", "second"];
    expect(completedChunkIds(ids, { second: ["c"] })).toBeUndefined();
    expect(completedChunkIds(ids, { second: ["c"], first: ["a", "b"] })).toEqual(["a", "b", "c"]);
    expect(completedChunkIds(ids, { first: ["a"], second: ["c"] })).toEqual(["a", "c"]);
    expect(() => completedChunkIds(ids, { first: new Error("no access") })).toThrow("no access");
  });

  test("joins the loaded chunks and the tail in order", () => {
    const results = { b: '[{"n":2}]', a: '[{"n":1}]' };
    expect(assembleActivity(live, results)).toEqual({
      currentActivity: '[{"n":1},{"n":2},{"n":3}]',
      currentContent: "Answer so far",
      pendingQuestion: undefined,
    });
  });

  test("waits for response text and joins corrected chunks in order", () => {
    const row = { ...live, contentChunkIds: ["start", "middle"], currentContent: " end" };
    const partial = { a: "[]", b: "[]", middle: " middle" };
    expect(assembleActivity(row, partial)).toBeUndefined();
    expect(assembleActivity(row, { ...partial, start: "First" })?.currentContent).toBe("First middle end");
    expect(assembleActivity(row, { ...partial, start: "Edited" })?.currentContent).toBe("Edited middle end");
  });

  test("is undefined until every chunk is in, so no step goes missing", () => {
    expect(assembleActivity(live, { a: '[{"n":1}]' })).toBeUndefined();
    expect(assembleActivity(undefined, {})).toBeUndefined();
  });

  test("is null once the turn has ended", () => {
    expect(assembleActivity(null, {})).toBeNull();
  });

  test("throws a chunk's error, as useQuery does", () => {
    const failed = { a: new Error("no access"), b: "[]" };
    expect(() => assembleActivity(live, failed)).toThrow("no access");
  });
});
