import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import { patchTaskState } from "../convex/_agentTasks/closeTimes";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|doc-source";
const STRANGER_CLERK_ID = "clerk|doc-source-stranger";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const strangerUserId = await ctx.db.insert("users", {
      clerkId: STRANGER_CLERK_ID,
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      createdBy: userId,
      workStatus: "in_progress",
      title: "Build the documents tab",
      status: "active",
      numId: 76,
    });
    const quickSessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      title: "Quick doc",
      status: "closed",
      workStatus: "in_progress",
      numId: 7,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Docs project",
      rawInput: "docs",
      numId: 3,
      updatedAt: now,
    });
    const mcpDocId = await ctx.db.insert("docs", {
      repoId,
      title: "MCP design doc",
      content: "Generated in chat",
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
      numId: 1,
      sourceKind: "session",
      sourceSessionId: sessionId,
    });
    const planDocId = await ctx.db.insert("docs", {
      repoId,
      title: "Saved plan",
      content: "Plan markdown",
      createdBy: userId,
      createdAt: now - 1,
      updatedAt: now - 1,
      numId: 2,
      sessionId,
    });
    const unlinkedId = await ctx.db.insert("docs", {
      repoId,
      title: "Manual upload",
      content: "Typed in the sidebar",
      createdBy: userId,
      createdAt: now - 2,
      updatedAt: now - 2,
      numId: 3,
    });
    return {
      userId,
      strangerUserId,
      repoId,
      sessionId,
      quickSessionId,
      projectId,
      mcpDocId,
      planDocId,
      unlinkedId,
    };
  });
  return {
    t,
    asUser: t.withIdentity({ subject: CLERK_ID }),
    asStranger: t.withIdentity({ subject: STRANGER_CLERK_ID }),
    ...ids,
  };
}

describe("doc source linkage", () => {
  test("document previews preserve order, follow edits and resolve chat titles live", async () => {
    const { t, asUser, repoId, mcpDocId, sessionId, unlinkedId } = await fixture();
    const list = () => asUser.query(api.docs.listDocuments, { repoId });
    const before = await list();
    await t.mutation(internal.migrations.backfillDocumentEntries, {});
    expect(await t.run(ctx => ctx.db.query("documentListEntries").collect())).toHaveLength(3);
    expect(await list()).toEqual(before);
    await t.run(ctx => ctx.db.patch(sessionId, { title: "New title" }));
    await asUser.mutation(api.docs.update, { id: mcpDocId, title: "Renamed", description: "**Preview**" });
    await asUser.mutation(api.docs.remove, { id: unlinkedId });
    const rows = await list();
    expect(rows).toHaveLength(2);
    expect(rows.find(row => row._id === mcpDocId)).toMatchObject({
      title: "Renamed", contentPreview: "Preview", source: { title: "New title" },
    });
    expect(rows).toEqual(await asUser.query(api.docs.list, { repoId }));
  }, TIMEOUT_MS);

  test(
    "listForSource returns MCP docs and the session plan doc, not unlinked",
    async () => {
      const f = await fixture();
      const sessionRows = await f.asUser.query(api.docs.listForSource, {
        source: { kind: "session", sessionId: f.sessionId },
      });
      expect(sessionRows.map((row) => row._id)).toEqual([
        f.mcpDocId,
        f.planDocId,
      ]);
      expect(sessionRows[0]?.source).toMatchObject({
        kind: "session",
        title: "Build the documents tab",
        numId: 76,
        owner: "vvedantb",
        repo: "eva",
      });
      expect(sessionRows[1]?.source?.kind).toBe("session");

      expect(
        await f.asUser.query(api.docs.listForSource, {
          source: { kind: "session", sessionId: f.quickSessionId },
        }),
      ).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "getBySession still returns only the plan-linked doc",
    async () => {
      const f = await fixture();
      const plan = await f.asUser.query(api.docs.getBySession, {
        sessionId: f.sessionId,
      });
      expect(plan?._id).toBe(f.planDocId);
    },
    TIMEOUT_MS,
  );

  test(
    "list still includes linked and unlinked docs with a source line",
    async () => {
      const f = await fixture();
      const all = await f.asUser.query(api.docs.list, { repoId: f.repoId });
      const byId = new Map(all.map((row) => [row._id, row]));
      expect(byId.get(f.mcpDocId)?.source?.kind).toBe("session");
      expect(byId.get(f.planDocId)?.source?.kind).toBe("session");
      expect(byId.get(f.unlinkedId)?.source).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "strangers cannot list another user's session documents",
    async () => {
      const f = await fixture();
      expect(
        await f.asStranger.query(api.docs.listForSource, {
          source: { kind: "session", sessionId: f.sessionId },
        }),
      ).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

test("project documents follow task moves and check current draft visibility", async () => {
  const { t, asUser, asStranger, projectId, sessionId, strangerUserId, mcpDocId } = await fixture();
  const source = { kind: "project" as const, projectId };
  const list = () => asUser.query(api.docs.listForSource, { source });
  await t.mutation(internal.migrations.indexProjectSources, { projectId });
  expect(await list()).toEqual([]);
  await t.run(ctx => patchTaskState(ctx, sessionId, { projectId }));
  expect((await list()).map(row => row._id)).toEqual([mcpDocId]);
  expect(await asStranger.query(api.docs.listForSource, { source })).toEqual([]);
  await t.run(ctx => patchTaskState(ctx, sessionId, { workStatus: "draft", createdBy: strangerUserId }));
  expect(await list()).toEqual([]);
  await t.run(ctx => patchTaskState(ctx, sessionId, { workStatus: "todo", projectId: undefined }));
  expect(await list()).toEqual([]);
}, TIMEOUT_MS);

test("Documents includes both document kinds and skips PR recaps and deleted docs", async () => {
  const { t, repoId, asUser, asStranger } = await fixture();
  await t.run(async ({ db }) => {
    const fields = { repoId, content: "content", createdAt: 1, updatedAt: 1 };
    await db.insert("docs", { ...fields, title: "Explicit", kind: "document" });
    await db.insert("docs", { ...fields, title: "Recap", kind: "pr-recap" });
    await db.insert("docs", { ...fields, title: "Deleted", deletedAt: 1 });
  });
  const all = await asUser.query(api.docs.list, { repoId });
  expect(await asUser.query(api.docs.listDocuments, { repoId })).toEqual(all.filter(doc => doc.kind !== "pr-recap"));
  expect(await asStranger.query(api.docs.listDocuments, { repoId })).toEqual([]);
});
