import { expect, test } from "bun:test";
import { allSessionPrsSettled } from "../convex/_sessions/prSettled";

test("no PRs at all is never settled", () => {
  expect(allSessionPrsSettled([])).toBe(false);
});

test("a session with one PR settles once it is merged or closed", () => {
  expect(allSessionPrsSettled(["merged"])).toBe(true);
  expect(allSessionPrsSettled(["closed"])).toBe(true);
  expect(allSessionPrsSettled(["open"])).toBe(false);
  expect(allSessionPrsSettled(["draft"])).toBe(false);
});

test("a still-open PR keeps the session unsettled after another merges", () => {
  expect(allSessionPrsSettled(["merged", "open"])).toBe(false);
  expect(allSessionPrsSettled(["merged", "draft"])).toBe(false);
});

test("settles once every PR is merged or closed", () => {
  expect(allSessionPrsSettled(["merged", "merged", "closed"])).toBe(true);
  expect(allSessionPrsSettled(["closed", "merged"])).toBe(true);
});
