import { expect, test } from "bun:test";
import fc from "fast-check";
import { groupLogsByType } from "@eva/shared/usageLogs";

const logArb = fc.record(
  {
    entityType: fc.constantFrom("quickTask", "session", "project-chat", "task-chat", "taskAudit", "doc"),
    projectId: fc.constantFrom("p1", "p2"),
    costUsd: fc.integer({ min: 0, max: 500 }).map((cents) => cents / 100),
  },
  { requiredKeys: ["entityType", "costUsd"] },
);

test("2f0f8401b: project-scoped spend rolls up into one group and groups partition every log", () => {
  fc.assert(
    fc.property(fc.array(logArb, { maxLength: 30 }), (logs) => {
      const groups = groupLogsByType(logs);
      const seen = groups.flatMap((group) => group.logs);
      expect(seen).toHaveLength(logs.length);
      expect(new Set(seen).size).toBe(logs.length);
      const projectGroups = groups.filter((group) => group.logs.some((log) => log.projectId !== undefined));
      expect(projectGroups.length).toBe(logs.some((log) => log.projectId !== undefined) ? 1 : 0);
      for (const group of projectGroups) {
        expect(group.logs.every((log) => log.projectId !== undefined)).toBe(true);
      }
      for (const group of groups) {
        if (projectGroups.includes(group)) continue;
        expect(new Set(group.logs.map((log) => log.entityType)).size).toBe(1);
        expect(group.type).toBe(group.logs[0]?.entityType ?? "");
      }
      for (const group of groups) {
        const sum = group.logs.reduce((total, log) => total + log.costUsd, 0);
        expect(group.total).toBeCloseTo(sum, 9);
      }
      for (let i = 1; i < groups.length; i++) {
        expect((groups[i - 1]?.total ?? 0) >= (groups[i]?.total ?? 0)).toBe(true);
      }
    }),
  );
});
