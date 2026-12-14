import { expect, test } from "bun:test";
import { pendingRoots, repoAdditionKey, updateAddition } from "./repoAdditions";

const repos = [{ fullName: "example/repo" }];

test("adding a child app does not count as adding its root", () => {
  const key = repoAdditionKey("example/repo", "apps/web");
  const adding = updateAddition({}, { key, phase: "adding" });
  const added = updateAddition(adding, { key, phase: "added" });
  expect(pendingRoots(repos, added)).toEqual(repos);
  expect(updateAddition(added, { key, phase: "adding" })).toBe(added);
});

test("Add All skips pending writes, retries failures and ignores added roots", () => {
  const key = repoAdditionKey("example/repo");
  const adding = updateAddition({}, { key, phase: "adding" });
  expect(pendingRoots(repos, adding)).toEqual([]);
  const failed = updateAddition(adding, {
    key,
    phase: "failed",
    reason: "offline",
  });
  expect(pendingRoots(repos, failed)).toEqual(repos);
  const retry = updateAddition(failed, { key, phase: "adding" });
  const added = updateAddition(retry, { key, phase: "added" });
  expect(pendingRoots(repos, added)).toEqual([]);
  expect(updateAddition(added, { key, phase: "failed", reason: "late" })).toBe(
    added,
  );
});
