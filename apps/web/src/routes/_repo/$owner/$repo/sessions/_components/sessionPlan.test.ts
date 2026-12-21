import { expect, test } from "bun:test";
import {
  buildPlanImplementationPrompt,
  planTitle,
} from "@eva/shared/sessionPlan";

test("plan title is the first heading", () => {
  expect(planTitle("# Checkout rework\n\nSteps")).toBe("Checkout rework");
  expect(planTitle("no heading")).toBeNull();
});

test("buildPlanImplementationPrompt prefixes the plan", () => {
  expect(buildPlanImplementationPrompt("  # A\nB  ")).toBe(
    "PLEASE IMPLEMENT THIS PLAN:\n# A\nB",
  );
});
