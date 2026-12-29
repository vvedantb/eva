import { convexTest } from "convex-test";
import { beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import {
  isLogoSourcePath,
  logoRootCandidatePaths,
  logoSearchRoots,
} from "../convex/_githubRepos/logo";
import schema from "../convex/schema";
import * as GithubAuth from "../convex/githubAuth";
import { modules } from "./_helpers/convexModules";

type Files = Record<string, string>;

const github = {
  branches: new Map<string, Files>(),
  defaultBranch: "main",
  truncated: false,
  reads: new Array<string>(),
};

const notFound = () =>
  Object.assign(new Error("Not Found"), { status: 404 });

function filesOn(branch: string): Files {
  const files = github.branches.get(branch);
  if (!files) throw notFound();
  return files;
}

const octokit = {
  rest: {
    repos: {
      get: async () => ({ data: { default_branch: github.defaultBranch } }),
      getBranch: async ({ branch }: { branch: string }) => {
        filesOn(branch);
        return { data: { commit: { commit: { tree: { sha: branch } } } } };
      },
      getContent: async ({ path, ref }: { path: string; ref: string }) => {
        github.reads.push(path);
        const contents = filesOn(ref)[path];
        if (contents === undefined) throw notFound();
        return {
          data: {
            type: "file",
            encoding: "base64",
            content: Buffer.from(contents).toString("base64"),
            size: contents.length,
          },
        };
      },
    },
    git: {
      getTree: async ({ tree_sha }: { tree_sha: string }) => ({
        data: {
          truncated: github.truncated,
          tree: github.truncated
            ? []
            : Object.keys(filesOn(tree_sha)).map((path) => ({
                path,
                type: "blob",
              })),
        },
      }),
    },
  },
};

const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => octokit,
}));

beforeEach(() => {
  github.branches.clear();
  github.defaultBranch = "main";
  github.truncated = false;
  github.reads.length = 0;
});

async function connectRepo(rootDirectory?: string) {
  const t = convexTest(schema, modules);
  const repoId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    return await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "v",
      installationId: 1,
      connectedBy: userId,
      defaultBaseBranch: "staging",
      rootDirectory,
    });
  });
  const sync = () =>
    t.action(internal._githubRepos.logoSync.syncLogo, { repoId });
  const logo = () =>
    t.run(async (ctx) => {
      const id = (await ctx.db.get(repoId))?.logoStorageId;
      return id === undefined ? null : await (await ctx.storage.get(id))?.text();
    });
  return { t, repoId, sync, logo };
}

async function syncedLogo(files: Files, rootDirectory?: string) {
  github.branches.set("staging", files);
  const repo = await connectRepo(rootDirectory);
  await repo.sync();
  return await repo.logo();
}

describe("search order", () => {
  test("is the app's root, its sub-apps, then the repo root", () => {
    expect(logoSearchRoots("packages/x")).toEqual([
      "packages/x",
      "packages/x/apps/web",
      "packages/x/apps/mobile",
      "packages/x/web",
      "packages/x/site",
      undefined,
    ]);
  });

  test("is the repo root, then its sub-apps, without a root directory", () => {
    expect(logoSearchRoots(undefined)).toEqual([
      undefined,
      "apps/web",
      "apps/mobile",
      "web",
      "site",
    ]);
  });

  test("resolves declared icons against the sub-app that declares them", () => {
    const html = `
      <link rel="icon" href="/brand.svg?v=2">
      <link rel="shortcut icon" href="./img/mark.png">
      <link rel="icon" href="https://cdn.example.com/x.png">
    `;
    expect(logoRootCandidatePaths("site", html).slice(0, 4)).toEqual([
      "site/public/brand.svg",
      "site/brand.svg",
      "site/img/mark.png",
      "site/public/favicon.svg",
    ]);
  });
});

describe("a logo sync", () => {
  test("prefers the root directory's own icon to a sub-app's", async () => {
    const logo = await syncedLogo(
      {
        "ui/apps/web/public/favicon.svg": "sub-app",
        "ui/favicon.ico": "direct",
        "favicon.svg": "repo",
      },
      "ui",
    );
    expect(logo).toBe("direct");
  });

  test("prefers a sub-app's icon to the repo root's", async () => {
    const logo = await syncedLogo(
      { "ui/web/public/favicon.svg": "sub-app", "favicon.svg": "repo" },
      "ui",
    );
    expect(logo).toBe("sub-app");
  });

  test.each([
    "apps/web/public/favicon.png",
    "apps/mobile/assets/icon.png",
    "assets/icon.png",
    "site/public/favicon.svg",
  ])("finds %s and reads nothing else", async (path) => {
    expect(await syncedLogo({ [path]: "icon" })).toBe("icon");
    expect(github.reads).toEqual([path]);
  });

  test("follows the icon a sub-app's index.html declares", async () => {
    const logo = await syncedLogo({
      "site/index.html": '<link rel="icon" href="/brand.svg">',
      "site/public/brand.svg": "declared",
      "site/public/favicon.svg": "common",
    });
    expect(logo).toBe("declared");
  });

  test("probes the candidates when GitHub truncates the listing", async () => {
    github.truncated = true;
    expect(await syncedLogo({ "web/public/favicon.svg": "icon" })).toBe("icon");
  });

  test("uses the default branch when the configured one is missing", async () => {
    github.branches.set("main", { "public/favicon.svg": "main" });
    const repo = await connectRepo();
    await repo.sync();
    expect(await repo.logo()).toBe("main");
  });

  test("uses the default branch before clearing a logo", async () => {
    github.branches.set("staging", {});
    github.branches.set("main", { "public/favicon.svg": "main" });
    const repo = await connectRepo();
    await repo.sync();
    expect(await repo.logo()).toBe("main");
  });

  test("clears the logo when neither branch has an icon", async () => {
    github.branches.set("staging", { "public/favicon.svg": "old" });
    github.branches.set("main", {});
    const repo = await connectRepo();
    await repo.sync();
    github.branches.set("staging", {});
    await repo.sync();
    expect(await repo.logo()).toBeNull();
  });
});

test("the backfill syncs connected, visible repos only", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const { t, repoId } = await connectRepo();
  await t.run(async (ctx) => {
    const repo = await ctx.db.get(repoId);
    if (!repo) return;
    const { _id, _creationTime, ...fields } = repo;
    await ctx.db.insert("githubRepos", { ...fields, connected: false });
    await ctx.db.insert("githubRepos", { ...fields, hidden: true });
  });
  expect(
    await t.mutation(internal._githubRepos.logo.syncAllLogos, {}),
  ).toEqual({ scheduled: 1 });
  vi.useRealTimers();
});

test("a push to a nested icon or index.html resyncs the logo", () => {
  for (const path of [
    "apps/web/public/favicon.png",
    "apps/mobile/assets/icon.png",
    "assets/favicon.svg",
    "site/index.html",
  ]) {
    expect(isLogoSourcePath(path)).toBe(true);
  }
  expect(isLogoSourcePath("apps/web/src/main.tsx")).toBe(false);
});
