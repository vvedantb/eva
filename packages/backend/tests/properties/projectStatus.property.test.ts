import { expect, test } from "bun:test";
import fc from "fast-check";
import { projectTaskNeedsYou } from "@eva/shared/projectStatus";
import { ALL_TASK_STATUSES } from "../../convex/_validators/enums";

const taskArb = fc.record(
  {
    id: fc.string(),
    taskNumber: fc.nat(),
    status: fc.constantFrom(...ALL_TASK_STATUSES),
    prState: fc.constantFrom("draft", "open", "merged", "closed"),
    approved: fc.boolean(),
    withCoordinator: fc.boolean(),
    halted: fc.constantFrom("failed", "cancelled"),
    usageLimited: fc.boolean(),
    runPending: fc.boolean(),
    turnOpen: fc.boolean(),
    coordinatorRetries: fc.nat({ max: 3 }),
    openAsk: fc.constantFrom("coordinator", "person"),
  },
  { requiredKeys: ["id", "status", "approved", "usageLimited", "runPending", "turnOpen"] },
);

test("94b1abf83: a project task needs review only when its own PR is open", () => {
  fc.assert(
    fc.property(taskArb, (task) => {
      if (projectTaskNeedsYou(task) === "review") {
        expect(task.prState).toBe("open");
      }
    }),
  );
});
