import { expect, test } from "bun:test";
import {
  CONTEXT_OVERLOAD_RATIO,
  contextCompactsAutomatically,
  contextUsedRatio,
} from "@eva/shared/contextUsage";

test("overload is the t3 90% threshold", () => {
  expect(CONTEXT_OVERLOAD_RATIO).toBe(0.9);
  expect(contextUsedRatio(91_000, 100_000)).toBeGreaterThan(
    CONTEXT_OVERLOAD_RATIO,
  );
  expect(contextUsedRatio(80_000, 100_000)).toBeLessThan(
    CONTEXT_OVERLOAD_RATIO,
  );
  expect(contextCompactsAutomatically("claude-opus-5")).toBe(true);
  expect(contextCompactsAutomatically("gpt-4o")).toBe(false);
});

test("an unknown window has no usable ratio", () => {
  expect(contextUsedRatio(50_000, null)).toBe(0);
});
