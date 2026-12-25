import { describe, expect, test } from "bun:test";
import { projectEstimateBar, projectLedgerHistory } from "./projectLedger";

const DAY = 24 * 60 * 60 * 1000;
const START = new Date(2026, 11, 1, 9).getTime();
const estimate = (createdDay: number, earliestDay: number, latestDay: number) => ({
  createdAt: START + createdDay * DAY,
  earliestAt: START + earliestDay * DAY,
  latestAt: START + latestDay * DAY,
  reason: "Because",
});

describe("the estimate bar", () => {
  const estimates = [estimate(0, 2, 4), estimate(1, 6, 10)];

  test("measures time against the newest estimate", () => {
    expect(projectEstimateBar({ startedAt: START }, estimates, START + 5 * DAY)).toEqual({
      kind: "running",
      elapsedRatio: 0.5,
      earliestRatio: 0.6,
      label: "1–5 days left",
      finish: "7–11 Dec",
    });
  });

  test("has no bar without an estimate, then ends as overdue or done", () => {
    const late = START + 11 * DAY;
    expect(projectEstimateBar({ startedAt: START }, [], late).kind).toBe("none");
    expect(projectEstimateBar({ startedAt: START }, estimates, late).kind).toBe("overdue");
    expect(
      projectEstimateBar({ startedAt: START, completedAt: late }, estimates, late).kind,
    ).toBe("done");
  });
});

describe("the ledger history", () => {
  const entry = (id: string, kind: "decision" | "change", day: number, supersededById?: string) => ({
    _id: id,
    kind,
    title: id,
    createdAt: START + day * DAY,
    supersededById,
  });
  const task = (id: string, shippedAt: number) => ({
    _id: id,
    title: id,
    workStatus: "done" as const,
    shippedAt,
  });
  const source = {
    log: [entry("change", "change", 3), entry("new", "decision", 2), entry("old", "decision", 1, "new")],
    estimates: [estimate(0, 2, 4), estimate(1, 2, 4), estimate(2.1, 6, 10)],
    tasks: [task("a", START + 4 * DAY), task("b", START + 4 * DAY + 1000)],
  };
  const titles = (showAll: boolean) =>
    projectLedgerHistory(source, showAll).days.flatMap((day) => day.events.map((event) => event.title));

  test("shows key events in time order and hides replaced and unchanged ones", () => {
    expect(titles(false)).toEqual([
      "Estimated finish: 3–5 Dec",
      "new",
      "Estimate moved from 3–5 Dec to 7–11 Dec",
      "2 tasks finished",
    ]);
    expect(projectLedgerHistory(source, false).hiddenCount).toBe(1);
  });

  test("show all adds the other log entries", () => {
    expect(titles(true)).toContain("change");
  });
});
