import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  pickSandboxRepoId,
  pickSnapshotCredentialRepoId,
} from "../../convex/_githubRepos/sandboxRepoPick";

type Sibling = {
  _id: string;
  rootDirectory?: string;
  hidden?: boolean;
  connectedBy?: string;
};

const siblingFieldsArb = fc.record(
  {
    rootDirectory: fc.constantFrom("web", "apps/web", "apps/api", "eprocurement", "packages/docs"),
    hidden: fc.boolean(),
    connectedBy: fc.constant("user"),
  },
  { requiredKeys: [] },
);

const scenarioArb = fc
  .array(fc.tuple(siblingFieldsArb, fc.boolean()), { minLength: 1, maxLength: 6 })
  .chain((rows) =>
    fc.record({
      siblings: fc.constant(
        rows.map(([fields], index): Sibling => ({ ...fields, _id: `repo${index}` })),
      ),
      withVercel: fc.constant(
        new Set(rows.flatMap(([, has], index) => (has ? [`repo${index}`] : []))),
      ),
      workflowIndex: fc.integer({ min: 0, max: rows.length }),
      workflowHasVercel: fc.boolean(),
    }),
  );

function setup(scenario: {
  siblings: Sibling[];
  withVercel: Set<string>;
  workflowIndex: number;
  workflowHasVercel: boolean;
}) {
  const workflowRepoId = `repo${scenario.workflowIndex}`;
  const withVercel = new Set(scenario.withVercel);
  if (scenario.workflowIndex >= scenario.siblings.length) {
    if (scenario.workflowHasVercel) withVercel.add(workflowRepoId);
    else withVercel.delete(workflowRepoId);
  }
  const hasVercel = async (repoId: string) => withVercel.has(repoId);
  return { workflowRepoId, withVercel, hasVercel };
}

test("b62205a39: the sandbox repo has a Vercel project id whenever the workflow repo or any app sibling has one", async () => {
  await fc.assert(
    fc.asyncProperty(scenarioArb, async (scenario) => {
      const { workflowRepoId, withVercel, hasVercel } = setup(scenario);
      const picked = await pickSandboxRepoId(workflowRepoId, scenario.siblings, hasVercel);
      const ids = new Set([workflowRepoId, ...scenario.siblings.map((s) => s._id)]);
      expect(ids.has(picked)).toBe(true);
      const anyCandidate =
        withVercel.has(workflowRepoId) ||
        scenario.siblings.some((s) => s.rootDirectory !== undefined && withVercel.has(s._id));
      if (anyCandidate) {
        expect(withVercel.has(picked)).toBe(true);
      }
    }),
  );
});

test("6e445e527: snapshot credentials for an app repo never borrow a sibling app's Vercel project", async () => {
  await fc.assert(
    fc.asyncProperty(scenarioArb, async (scenario) => {
      const { workflowRepoId, hasVercel } = setup(scenario);
      const picked = await pickSnapshotCredentialRepoId(workflowRepoId, scenario.siblings, hasVercel);
      const workflowRow = scenario.siblings.find((s) => s._id === workflowRepoId);
      if (workflowRow?.rootDirectory !== undefined) {
        expect(picked).toBe(workflowRepoId);
      }
    }),
  );
});
