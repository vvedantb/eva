import { describe, expect, test } from "bun:test";
import { matchRepoByName, type RepoInfo } from "../convex/mcp/toolShared";

function repo(id: string, rootDirectory: string | null): RepoInfo {
  return { id, owner: "acme", name: "mono", rootDirectory, mcpRootPrompt: null };
}

const repos = [repo("root", null), repo("web", "apps/web"), repo("mcp", "apps/mcp")];

function errorText(result: ReturnType<typeof matchRepoByName>): string {
  if ("repo" in result) throw new Error(`expected an error, got ${result.repo.id}`);
  return JSON.stringify(result);
}

function listedApps(): string[] {
  const match = /Available apps: ([^"\\]*)/.exec(
    errorText(matchRepoByName(repos, "acme/mono", undefined)),
  );
  if (!match) throw new Error("no app list in error");
  return match[1].split(", ");
}

describe("matchRepoByName", () => {
  test("every listed app selects its entry", () => {
    const apps = listedApps();
    expect(apps).toEqual(["(root)", "apps/web", "apps/mcp"]);
    const picked = apps.map((app) => {
      const result = matchRepoByName(repos, "acme/mono", app);
      if (!("repo" in result)) throw new Error(`listed app "${app}" errored`);
      return result.repo.id;
    });
    expect(picked).toEqual(["root", "web", "mcp"]);
  });

  test("root aliases and last segment select their entry", () => {
    for (const app of ["root", ".", "/", "ROOT"]) {
      const result = matchRepoByName(repos, "mono", app);
      expect("repo" in result && result.repo.id).toBe("root");
    }
    const web = matchRepoByName(repos, "mono", "web");
    expect("repo" in web && web.repo.id).toBe("web");
  });

  test("an unlisted app errors and lists only selectable apps", () => {
    expect(errorText(matchRepoByName(repos, "acme/mono", "desktop"))).toContain(
      "Available apps: (root), apps/web, apps/mcp",
    );
  });

  test("an omitted app does not guess the root", () => {
    expect(errorText(matchRepoByName(repos, "acme/mono", undefined))).toContain(
      'Specify the \\"app\\" parameter',
    );
  });
});
