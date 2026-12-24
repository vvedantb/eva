import { expect, test } from "bun:test";
import { recentActivity } from "./liveActivity";

test("a long turn's activity stays small and keeps the newest steps", () => {
  const steps = Array.from({ length: 400 }, (_, index) => ({
    type: "bash",
    label: `Step ${index + 1}`,
    status: "complete",
    command: "x".repeat(600),
    output: "y".repeat(1400),
  }));
  const recent = recentActivity(JSON.stringify(steps));
  expect(recent?.stepCount).toBe(400);
  expect(recent?.recentSteps.at(-1)?.label).toBe("Step 400");
  expect(JSON.stringify(recent).length).toBeLessThan(3000);
});

test("activity that is not a step list still shows", () => {
  expect(recentActivity("Working")).toEqual({ stepCount: 1, recentSteps: [{ label: "Working" }] });
  expect(recentActivity("")).toBeUndefined();
});
