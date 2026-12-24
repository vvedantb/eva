import { describe, expect, test } from "bun:test";
import { buildStaleDocPatch } from "../convex/_agentJobs/staleDoc";

const NOW = 1_800_000_000_000;

describe("buildStaleDocPatch", () => {
  test("flips a pending recap to a recoverable error", () => {
    const patch = buildStaleDocPatch({ prRecapStatus: "pending" }, NOW);

    expect(patch.activeWorkflowId).toBeUndefined();
    expect(patch.prRecapStatus).toBe("error");
    expect(patch.prRecapError).toBe("Recap generation timed out");
    expect(patch.updatedAt).toBe(NOW);
  });

  test("never re-errors a recap that already finished", () => {
    expect(buildStaleDocPatch({ prRecapStatus: "ready" }, NOW)).toEqual({
      activeWorkflowId: undefined,
    });
    expect(buildStaleDocPatch({ prRecapStatus: "error" }, NOW)).toEqual({
      activeWorkflowId: undefined,
    });
    expect(buildStaleDocPatch({}, NOW)).toEqual({
      activeWorkflowId: undefined,
    });
  });
});
