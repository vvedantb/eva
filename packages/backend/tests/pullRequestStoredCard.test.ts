import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { parseGithubItemLink } from "@eva/shared";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

async function fixture() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const outsiderId = await ctx.db.insert("users", { clerkId: "clerk|eve" });
    const repo = { owner: "Acme", name: "Web", installationId: 1 };
    const repoId = await ctx.db.insert("githubRepos", {
      ...repo,
      connectedBy: userId,
    });
    await ctx.db.insert("githubRepos", { ...repo, connectedBy: outsiderId });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix it",
      status: "active",
      branchName: "eva/session",
    });
    await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: "https://github.com/Acme/Web/pull/7",
      prNumber: 7,
      title: "Fix login",
      state: "draft",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      createdAt: 0,
      updatedAt: 0,
    });
  });
  return (clerkId: string, href: string) => {
    const link = parseGithubItemLink(href);
    if (link === null) throw new Error(`Not a GitHub link: ${href}`);
    return t
      .withIdentity({ subject: clerkId })
      .query(api.pullRequests.getStoredCard, {
        owner: link.owner,
        name: link.name,
        prNumber: link.number,
      });
  };
}

const CARD = { title: "Fix login", status: "open", draft: true } as const;

test("every way to write the link finds the one stored PR", async () => {
  const cardFor = await fixture();
  for (const href of [
    "https://github.com/Acme/Web/pull/7",
    "https://github.com/Acme/Web/pull/7/files?w=1#diff",
    "https://github.com/acme/web/pull/7",
  ]) {
    expect(await cardFor("clerk|ada", href)).toEqual(CARD);
  }
  expect(
    await cardFor("clerk|ada", "https://github.com/Acme/Web/pull/8"),
  ).toBeNull();
});

test("a caller who cannot read the row's repo gets nothing", async () => {
  const cardFor = await fixture();
  for (const href of [
    "https://github.com/Acme/Web/pull/7",
    "https://github.com/acme/web/pull/7",
  ]) {
    expect(await cardFor("clerk|eve", href)).toBeNull();
  }
});
