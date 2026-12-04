import { expect, test } from "bun:test";
import fc from "fast-check";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { resolveSessionBaseBranch } from "../../convex/_sessions/baseBranch";

const branchName = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,30}$/);
const padding = fc.constantFrom("", " ", "  ", "\t", "\n");
const maybeBranch = fc.option(fc.oneof(branchName, padding, fc.string()), {
  nil: undefined,
});
const repoArb = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  fc.record({ defaultBaseBranch: maybeBranch }),
);

test("edefc7d11: a session's own base branch wins over the repo default", () => {
  fc.assert(
    fc.property(branchName, padding, padding, repoArb, (branch, before, after, repo) => {
      const resolved = resolveSessionBaseBranch(
        { baseBranch: `${before}${branch}${after}` },
        repo,
      );
      expect(resolved).toBe(branch);
    }),
  );
});

test("edefc7d11: the resolved base branch is never blank and falls back in order", () => {
  fc.assert(
    fc.property(maybeBranch, repoArb, (sessionBranch, repo) => {
      const resolved = resolveSessionBaseBranch({ baseBranch: sessionBranch }, repo);
      expect(resolved.trim().length).toBeGreaterThan(0);
      const sessionTrimmed = sessionBranch?.trim() ?? "";
      const repoTrimmed = repo?.defaultBaseBranch?.trim() ?? "";
      const expected =
        sessionTrimmed.length > 0
          ? sessionTrimmed
          : repoTrimmed.length > 0
            ? repoTrimmed
            : FALLBACK_GIT_BASE_BRANCH;
      expect(resolved).toBe(expected);
    }),
  );
});
