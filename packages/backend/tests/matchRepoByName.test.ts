import { describe, expect, test } from "bun:test";
import { matchRepoByName, type RepoInfo } from "../convex/mcp/toolShared";

function repo(
  id: string,
  rootDirectory: string | null,
  hidden = false,
): RepoInfo {
  return {
    id,
    owner: "acme",
    name: "mono",
    rootDirectory,
    mcpRootPrompt: null,
    hidden,
  };
}

const visibleRoot = [
  repo("root", null),
  repo("web", "apps/web"),
  repo("mcp", "apps/mcp"),
];
const hiddenRoot = [
  repo("root", null, true),
  repo("web", "apps/web"),
  repo("mcp", "apps/mcp"),
];

function errorText(result: ReturnType<typeof matchRepoByName>): string {
  if ("repo" in result) {
    throw new Error(`expected an error, got ${result.repo.id}`);
  }
  return JSON.stringify(result);
}

function pickedId(
  repos: RepoInfo[],
  name: string,
  app: string | undefined,
): string {
  const result = matchRepoByName(repos, name, app);
  if (!("repo" in result)) throw new Error(errorText(result));
  return result.repo.id;
}

function listedApps(repos: RepoInfo[]): string[] {
  const match = /Available apps: ([^"\\]*)/.exec(
    errorText(matchRepoByName(repos, "acme/mono", undefined)),
  );
  if (!match) throw new Error("no app list in error");
  return match[1].split(", ");
}

describe("matchRepoByName", () => {
  test("every listed app selects its entry", () => {
    for (const repos of [visibleRoot, hiddenRoot]) {
      const apps = listedApps(repos);
      const picked = apps.map((app) => pickedId(repos, "acme/mono", app));
      expect(picked).toEqual(
        repos.filter((r) => !r.hidden).map((r) => r.id),
      );
    }
  });

  test("a hidden root is never listed or selected", () => {
    expect(listedApps(hiddenRoot)).toEqual(["apps/web", "apps/mcp"]);
    for (const app of ["(root)", "root", ".", "/"]) {
      expect(errorText(matchRepoByName(hiddenRoot, "mono", app))).toContain(
        "Available apps: apps/web, apps/mcp",
      );
    }
  });

  test("a visible root is selected by its aliases", () => {
    for (const app of ["(root)", "root", ".", "/"]) {
      expect(pickedId(visibleRoot, "mono", app)).toBe("root");
    }
  });

  test("the last path segment selects an app", () => {
    expect(pickedId(hiddenRoot, "mono", "web")).toBe("web");
  });

  test("a repo with one visible entry needs no app", () => {
    const repos = [repo("root", null, true), repo("web", "apps/web")];
    expect(pickedId(repos, "acme/mono", undefined)).toBe("web");
  });

  test("an unlisted app errors", () => {
    expect(errorText(matchRepoByName(hiddenRoot, "mono", "desktop"))).toContain(
      "none matched",
    );
  });

  test("an omitted app does not guess", () => {
    expect(errorText(matchRepoByName(visibleRoot, "mono", undefined))).toContain(
      'Specify the \\"app\\" parameter',
    );
  });
});
