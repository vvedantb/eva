import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  fetchGitHubDeploymentSnapshot,
  type DeploymentListItem,
  type GitHubReposDeploymentApi,
} from "../../convex/_github/deploymentSnapshot";

const appArb = fc.constantFrom("web", "mcp", "docs", "admin", "Web");

const deploymentsArb = fc
  .array(
    fc.tuple(appArb, fc.constantFrom("Preview – ", "production-", "")),
    { minLength: 1, maxLength: 6 },
  )
  .map((rows) =>
    rows.map(
      ([app, prefix], index): DeploymentListItem => ({
        id: index + 1,
        environment: `${prefix}${app}`,
      }),
    ),
  );

function fakeRepos(deployments: DeploymentListItem[]): GitHubReposDeploymentApi {
  return {
    getBranch: async () => ({ data: { commit: { sha: "abc123" } } }),
    listDeployments: async () => ({ data: deployments }),
    listDeploymentStatuses: async (args) => ({
      data: [
        {
          state: "success",
          environment_url: `https://d${args.deployment_id}.example.com`,
        },
      ],
    }),
  };
}

test("e652c1ef3: with a project filter, the chosen deployment always matches the project and never falls back to a sibling app", async () => {
  await fc.assert(
    fc.asyncProperty(deploymentsArb, appArb, async (deployments, project) => {
      const snapshot = await fetchGitHubDeploymentSnapshot({
        repos: fakeRepos(deployments),
        owner: "o",
        repo: "r",
        branch: "eva/task-1",
        deploymentProjectName: project,
      });
      const anyMatch = deployments.some((d) =>
        d.environment.toLowerCase().includes(project.toLowerCase()),
      );
      if (!anyMatch) {
        expect(snapshot.kind).toBe("no_project_match");
        return;
      }
      expect(snapshot.kind).toBe("status");
      if (snapshot.kind === "status") {
        expect(
          snapshot.environment.toLowerCase().includes(project.toLowerCase()),
        ).toBe(true);
      }
    }),
  );
});
