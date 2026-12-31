import assert from "node:assert/strict";
import { test } from "node:test";
import { retiredTermsIn } from "./check-retired-terms.mjs";

test("finds the old name, also when a line break splits it", () => {
  const found = retiredTermsIn("apps/web/src/a.tsx", "one\nin the quick\n  tasks list");
  assert.deepEqual(found.map(({ line, found }) => [line, found]), [[2, "quick tasks"]]);
});

test("a link path counts only in text agents read", () => {
  assert.equal(retiredTermsIn("packages/shared/src/repoPath.ts", '"quick-tasks"').length, 0);
  assert.equal(retiredTermsIn("packages/backend/convex/prompts/shared.ts", "sessions, quick-tasks").length, 1);
});
