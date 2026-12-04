import { expect, test } from "bun:test";
import fc from "fast-check";
import type { Id } from "../../convex/_generated/dataModel";
import { buildAutomationRunBranchName } from "../../convex/_git/branchNames";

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
