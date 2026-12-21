import { expect, test } from "bun:test";
import fc from "fast-check";
import { groupRuns } from "@eva/shared/usageLogs";

const logArb = fc.record(
  {
    entityType: fc.constantFrom("quickTask", "session", "project-chat", "task-chat", "taskAudit", "doc"),
    projectId: fc.constantFrom("p1", "p2"),
    costUsd: fc.integer({ min: 0, max: 500 }).map((cents) => cents / 100),
  },
  { requiredKeys: ["entityType", "costUsd"] },
);

test("2f0f8401b: runs split into one group per project and per type outside projects, partitioning every log", () => {
  fc.assert(
    fc.property(fc.array(logArb, { maxLength: 30 }), (logs) => {
      const { projects, other } = groupRuns(logs, (id) => `Project ${id}`);
      const seen = [...projects, ...other].flatMap((group) => group.logs);
      expect(seen).toHaveLength(logs.length);
      expect(new Set(seen).size).toBe(logs.length);
      for (const group of projects) {
        expect(new Set(group.logs.map((log) => log.projectId))).toEqual(new Set([group.key]));
        expect(group.title).toBe(`Project ${group.key}`);
      }
      for (const group of other) {
        expect(group.logs.every((log) => log.projectId === undefined && log.entityType === group.key)).toBe(true);
      }
      for (const section of [projects, other]) {
        for (const group of section) {
          const sum = group.logs.reduce((total, log) => total + log.costUsd, 0);
          expect(group.total).toBeCloseTo(sum, 9);
        }
        for (let i = 1; i < section.length; i++) {
          expect((section[i - 1]?.total ?? 0) >= (section[i]?.total ?? 0)).toBe(true);
        }
      }
    }),
  );
});
