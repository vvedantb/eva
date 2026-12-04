import { expect, test } from "bun:test";
import fc from "fast-check";
import { matchRepoByName, type RepoInfo } from "../../convex/mcp/toolShared";

const wordArb = fc.stringMatching(/^[a-z][a-z0-9]{0,9}$/);

const monorepoArb = fc
  .record({
    owner: wordArb,
    name: wordArb,
    apps: fc.uniqueArray(wordArb, { minLength: 2, maxLength: 6 }),
  })
  .chain(({ owner, name, apps }) =>
    fc.record({
      owner: fc.constant(owner),
      name: fc.constant(name),
      target: fc.constantFrom(...apps),
      repos: fc
        .shuffledSubarray(apps, { minLength: apps.length, maxLength: apps.length })
        .map((order) =>
          order.map(
            (app): RepoInfo => ({
              id: app,
              owner,
              name,
              rootDirectory: `apps/${app}`,
              mcpRootPrompt: null,
            }),
          ),
        ),
    }),
  );

test("bac71fe93: naming a monorepo app picks that app's repo regardless of repo order", () => {
  fc.assert(
    fc.property(monorepoArb, ({ owner, name, target, repos }) => {
      const result = matchRepoByName(repos, `${owner}/${name}`, target.toUpperCase());
      expect("repo" in result && result.repo.rootDirectory).toBe(`apps/${target}`);
    }),
  );
});

test("bac71fe93: an ambiguous monorepo name without an app never silently picks a repo", () => {
  fc.assert(
    fc.property(monorepoArb, ({ name, repos }) => {
      const result = matchRepoByName(repos, name, undefined);
      expect("repo" in result).toBe(false);
    }),
  );
});
