import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  MAX_SETTLED_BACKGROUND_AGENTS,
  mergeBackgroundAgents,
  pruneSettledBackgroundAgents,
} from "../../convex/_sessions/backgroundAgents";
import type { BackgroundAgentEntry } from "../../convex/_validators/tableFields";

const entryArb: fc.Arbitrary<BackgroundAgentEntry> = fc.record(
  {
    toolUseId: fc.string({ minLength: 1, maxLength: 6 }),
    taskId: fc.constantFrom("t1", "t2", "t3"),
    status: fc.constantFrom("running", "completed", "failed", "stale"),
    startedAt: fc.integer({ min: 0, max: 1_000 }),
    settledAt: fc.integer({ min: 0, max: 1_000 }),
  },
  { requiredKeys: ["toolUseId", "status", "startedAt"] },
);

const entriesArb = fc.uniqueArray(entryArb, {
  selector: (entry) => entry.toolUseId,
  maxLength: 3 * MAX_SETTLED_BACKGROUND_AGENTS,
  size: "max",
});

function settledCount(entries: BackgroundAgentEntry[]): number {
  return entries.filter((entry) => entry.settledAt !== undefined).length;
}

test("e4e0d2237: merging background agents keeps at most the settled cap", () => {
  fc.assert(
    fc.property(entriesArb, fc.array(entryArb, { maxLength: 2 * MAX_SETTLED_BACKGROUND_AGENTS, size: "max" }), (existing, patches) => {
      expect(settledCount(mergeBackgroundAgents(existing, patches))).toBeLessThanOrEqual(MAX_SETTLED_BACKGROUND_AGENTS);
    }),
    { numRuns: 200 },
  );
});

test("e4e0d2237: pruning keeps every unsettled entry and the newest settled ones, in order", () => {
  fc.assert(
    fc.property(entriesArb, (entries) => {
      const kept = pruneSettledBackgroundAgents(entries);
      expect(kept.filter((entry) => entry.settledAt === undefined)).toEqual(
        entries.filter((entry) => entry.settledAt === undefined),
      );
      expect(entries.filter((entry) => kept.includes(entry))).toEqual(kept);
      expect(settledCount(kept)).toBe(Math.min(settledCount(entries), MAX_SETTLED_BACKGROUND_AGENTS));
      const keptTimes = kept.flatMap((entry) => (entry.settledAt === undefined ? [] : [entry.settledAt]));
      const droppedTimes = entries
        .filter((entry) => !kept.includes(entry))
        .flatMap((entry) => (entry.settledAt === undefined ? [] : [entry.settledAt]));
      if (keptTimes.length > 0 && droppedTimes.length > 0) {
        expect(Math.min(...keptTimes)).toBeGreaterThanOrEqual(Math.max(...droppedTimes));
      }
    }),
    { numRuns: 200 },
  );
});
