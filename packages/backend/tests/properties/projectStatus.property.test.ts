import { expect, test } from "bun:test";
import fc from "fast-check";
import { projectTaskNeedsYou } from "@eva/shared/projectStatus";
import {
  projectStatusFromRows,
  projectTaskStatusSections,
} from "@eva/shared/projectView";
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

const rowArb = fc.oneof(
  taskArb.map((facts) => ({ status: facts.status, prState: facts.prState, facts })),
  fc.record(
    {
      status: fc.constantFrom(...ALL_TASK_STATUSES),
      prState: fc.constantFrom("draft", "open", "merged", "closed"),
      approvedAt: fc.nat(),
      handedToCoordinatorAt: fc.nat(),
      coordinatorRetries: fc.nat({ max: 3 }),
      locked: fc.boolean(),
      failed: fc.boolean(),
    },
    { requiredKeys: ["status", "failed"] },
  ),
);

test("#1771 #1809 #1332: the card and Tasks tab Needs you counts equal the rows that show a reason", () => {
  fc.assert(
    fc.property(fc.array(rowArb, { maxLength: 12 }), (generated) => {
      const rows = generated.map((row, index) => {
        const id = `task${index}`;
        return {
          ...row,
          _id: id,
          createdAt: index,
          facts: "facts" in row ? { ...row.facts, id } : undefined,
        };
      });
      const failed = new Set(
        generated.flatMap((row, index) =>
          "failed" in row && row.failed ? [`task${index}`] : [],
        ),
      );
      const { counts, needsYou } = projectStatusFromRows(
        rows,
        failed,
        undefined,
      );
      const needsYouRows =
        projectTaskStatusSections(rows, failed).find(
          (section) => section.status === "blocked",
        )?.tasks ?? [];
      expect(
        needsYouRows.filter(({ view }) => view.needsYou !== undefined).length,
      ).toBe(counts.blocked);
      expect(needsYouRows.length).toBe(counts.blocked);
      expect(needsYou.map(({ id }) => id).sort()).toEqual(
        needsYouRows.map(({ row }) => row._id).sort(),
      );
    }),
  );
});
