import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  EVA_BRANCH_PREFIX,
  buildProjectBranchName,
} from "../../convex/_git/branchNames";

const projectIdArb = fc.stringMatching(/^[a-z0-9]{1,32}$/);
const versionArb = fc.integer({ min: 1, max: 10_000 });

const pairArb = projectIdArb.chain((idA) =>
  fc.record({
    idA: fc.constant(idA),
    idB: fc.oneof(fc.constant(idA), projectIdArb),
    versionA: versionArb,
    versionB: fc.oneof(versionArb, fc.integer({ min: 1, max: 3 })),
  }),
);

test("a06d4b644: project branch names are eva-prefixed and distinct for every (project, version) pair", () => {
  fc.assert(
    fc.property(pairArb, ({ idA, idB, versionA, versionB }) => {
      const nameA = buildProjectBranchName(idA, versionA);
      const nameB = buildProjectBranchName(idB, versionB);
      expect(nameA.startsWith(EVA_BRANCH_PREFIX)).toBe(true);
      expect(nameA === nameB).toBe(idA === idB && versionA === versionB);
    }),
  );
});
