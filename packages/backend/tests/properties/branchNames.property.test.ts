import { expect, test } from "bun:test";
import fc from "fast-check";
import type { Id } from "../../convex/_generated/dataModel";
import { EVA_BRANCH_PREFIX } from "@eva/shared/branchPublish";
import {
  buildAutomationRunBranchName,
  buildProjectBranchName,
} from "../../convex/_git/branchNames";

function isAutomationId(value: string): value is Id<"automations"> {
  return /^[a-z0-9]{20,32}$/.test(value);
}

function isRunId(value: string): value is Id<"automationRuns"> {
  return /^[a-z0-9]{20,32}$/.test(value);
}

const convexIdArb = fc.stringMatching(/^[a-z0-9]{20,32}$/);

test("0bc3f7496: each automation run gets its own eva-owned branch", () => {
  fc.assert(
    fc.property(
      convexIdArb.filter(isAutomationId),
      fc.uniqueArray(convexIdArb.filter(isRunId), { minLength: 2, maxLength: 6 }),
      (automationId, runIds) => {
        const branches = runIds.map((runId) => buildAutomationRunBranchName(automationId, runId));
        expect(new Set(branches).size).toBe(runIds.length);
        for (const branch of branches) {
          expect(branch.startsWith("eva/")).toBe(true);
          expect(branch).toContain(automationId);
        }
      },
    ),
  );
});
const projectIdArb = fc.stringMatching(/^[a-z0-9]{1,32}$/);
const versionArb = fc.integer({ min: 1, max: 10_000 });

const pairArb = projectIdArb.chain((idA) =>
  fc.record({
    idA: fc.constant(idA),
    idB: fc.oneof(fc.constant(idA), projectIdArb),
    versionA: versionArb,
    versionB: fc.oneof(versionArb, fc.integer({ min: 1, max: 3 })),
  }),
);

test("a06d4b644: project branch names are eva-prefixed and distinct for every (project, version) pair", () => {
  fc.assert(
    fc.property(pairArb, ({ idA, idB, versionA, versionB }) => {
      const nameA = buildProjectBranchName(idA, versionA);
      const nameB = buildProjectBranchName(idB, versionB);
      expect(nameA.startsWith(EVA_BRANCH_PREFIX)).toBe(true);
      expect(nameA === nameB).toBe(idA === idB && versionA === versionB);
    }),
  );
});
