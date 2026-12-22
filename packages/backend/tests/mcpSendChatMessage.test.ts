import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { recordPullRequest } from "../convex/_pullRequests/store";
import { canonicalPrUrl } from "../convex/mcp/sessionRef";
import { mcpModelArg } from "../convex/mcp/toolShared";
import { resolveAgentModel } from "../convex/mcp/orchestratorDelivery";
import { normalizeAIModel } from "../convex/_validators/aiModels";
import { modules } from "./_helpers/convexModules";
import type { Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";


const PR_URL = "https://github.com/vvedantb/eva/pull/664";
const TASK_PR_URL = "https://github.com/vvedantb/eva/pull/665";
const PROJECT_PR_URL = "https://github.com/vvedantb/eva/pull/666";

function insertSession(
  ctx: MutationCtx,
  row: {
    repoId: Id<"githubRepos">;
    userId: Id<"users">;
    title: string;
    numId: number;
    workStatus: "todo" | "in_progress" | "code_review";
    projectId?: Id<"projects">;
    branchName?: string;
  },
) {
  return ctx.db.insert("sessions", {
    ...row,
    createdBy: row.userId,
    status: "active",
    updatedAt: Date.now(),
  });
}

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const ownerUserId = await ctx.db.insert("users", {});
    const strangerUserId = await ctx.db.insert("users", {});
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: ownerUserId,
    });
    const otherRepoId = await ctx.db.insert("githubRepos", {
      owner: "someone",
      name: "else",
      installationId: 2,
      connectedBy: strangerUserId,
    });
    const sessionId = await insertSession(ctx, {
      repoId,
      userId: ownerUserId,
      title: "Fix the login bug",
      workStatus: "in_progress",
      numId: 42,
      branchName: "eva/session-login",
    });
    const strangerSessionId = await insertSession(ctx, {
      repoId: otherRepoId,
      userId: strangerUserId,
      title: "Not yours",
      workStatus: "in_progress",
      numId: 7,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId: ownerUserId,
      title: "Billing revamp",
      rawInput: "revamp billing",
      numId: 42,
      branchName: "eva/project-billing",
      updatedAt: now,
    });
    const projectSessionId = await insertSession(ctx, {
      repoId,
      userId: ownerUserId,
      title: "Bump the deps",
      workStatus: "code_review",
      numId: 43,
      projectId,
    });
    await recordPullRequest(ctx, {
      owner: { kind: "session", sessionId: projectSessionId },
      repoId,
      prUrl: TASK_PR_URL,
      state: "open",
      primary: true,
      origin: "eva",
    });
    await recordPullRequest(ctx, {
      owner: { kind: "session", sessionId },
      repoId,
      prUrl: PR_URL,
      state: "open",
      primary: true,
      origin: "eva",
    });
    await recordPullRequest(ctx, {
      owner: { kind: "project", projectId },
      repoId,
      prUrl: PROJECT_PR_URL,
      state: "open",
      primary: true,
      origin: "eva",
    });
    return {
      ownerUserId,
      strangerUserId,
      repoId,
      otherRepoId,
      sessionId,
      strangerSessionId,
      projectSessionId,
      projectId,
    };
  });
  return { t, ...ids };
}

describe("resolving the chat an MCP caller named", () => {
  test("any PR a session holds reaches it, not only its main one", async () => {
    const f = await fixture();
    const sidePrUrl = "https://github.com/vvedantb/eva/pull/667";
    await f.t.run(async (ctx) => {
      await recordPullRequest(ctx, {
        owner: { kind: "session", sessionId: f.sessionId },
        repoId: f.repoId,
        prUrl: sidePrUrl,
        state: "open",
        primary: false,
        origin: "agent",
      });
    });
    const resolved = await f.t.query(
      internal.mcp.queries.resolveChatTargetForUser,
      { userId: f.ownerUserId, prUrl: sidePrUrl },
    );
    expect(resolved?.targetId).toBe(f.sessionId);
    expect(resolved?.prUrl).toBe(PR_URL);
  });

  test("the owner reaches their session by Convex id, PR url, and numId", async () => {
    const f = await fixture();

    for (const ref of [
      { id: f.sessionId },
      { prUrl: PR_URL },
      { numId: 42, kind: "session" as const, repoId: f.repoId },
    ]) {
      const resolved = await f.t.query(
        internal.mcp.queries.resolveChatTargetForUser,
        { userId: f.ownerUserId, ...ref },
      );
      expect(resolved?.kind).toBe("session");
      expect(resolved?.targetId).toBe(f.sessionId);
      expect(resolved?.repoOwner).toBe("vvedantb");
      expect(resolved?.numId).toBe(42);
      expect(resolved?.prUrl).toBe(PR_URL);
    }
  });

  test("a project session is reachable by id, its PR url, and its session number", async () => {
    const f = await fixture();

    for (const ref of [
      { id: f.projectSessionId },
      { prUrl: TASK_PR_URL },
      { numId: 43, kind: "session" as const, repoId: f.repoId },
    ]) {
      const resolved = await f.t.query(
        internal.mcp.queries.resolveChatTargetForUser,
        { userId: f.ownerUserId, ...ref },
      );
      expect(resolved?.kind).toBe("session");
      expect(resolved?.targetId).toBe(f.projectSessionId);
      expect(resolved?.title).toBe("Bump the deps");
      expect(resolved?.status).toBe("code_review");
      expect(resolved?.projectId).toBe(f.projectId);
      expect(resolved?.projectNumId).toBe(42);
    }
  });

  test("a project's chat is reachable by id, PR url, and numId", async () => {
    const f = await fixture();

    for (const ref of [
      { id: f.projectId },
      { prUrl: PROJECT_PR_URL },
      { numId: 42, kind: "project" as const, repoId: f.repoId },
    ]) {
      const resolved = await f.t.query(
        internal.mcp.queries.resolveChatTargetForUser,
        { userId: f.ownerUserId, ...ref },
      );
      expect(resolved?.kind).toBe("project");
      expect(resolved?.targetId).toBe(f.projectId);
      expect(resolved?.status).toBe("in_progress");
    }
  });

  test("kind picks between the rows that both number themselves 42", async () => {
    const f = await fixture();
    const byKind = await Promise.all(
      (["session", "project"] as const).map((kind) =>
        f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
          userId: f.ownerUserId,
          numId: 42,
          kind,
          repoId: f.repoId,
        }),
      ),
    );
    expect(byKind.map((hit) => hit?.targetId)).toEqual([
      f.sessionId,
      f.projectId,
    ]);
  });

  test("a Convex id is never mistaken for another table's row", async () => {
    const f = await fixture();
    expect(
      await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
        userId: f.ownerUserId,
        id: f.projectId,
        kind: "session",
      }),
    ).toBeNull();
  });

  test("a chat in a repo the caller cannot reach resolves to nothing", async () => {
    const f = await fixture();
    const resolved = await f.t.query(
      internal.mcp.queries.resolveChatTargetForUser,
      { userId: f.ownerUserId, id: f.strangerSessionId },
    );
    expect(resolved).toBeNull();
  });

  test("a numId is not enough on its own, and belongs to its own repo only", async () => {
    const f = await fixture();
    expect(
      await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
        userId: f.ownerUserId,
        numId: 42,
        repoId: f.repoId,
      }),
    ).toBeNull();
    expect(
      await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
        userId: f.ownerUserId,
        numId: 42,
        kind: "session",
      }),
    ).toBeNull();
    expect(
      await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
        userId: f.ownerUserId,
        numId: 42,
        kind: "session",
        repoId: f.otherRepoId,
      }),
    ).toBeNull();
  });

  test("an unknown reference and a deleted session both resolve to nothing, unless asked to restore", async () => {
    const f = await fixture();
    expect(
      await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
        userId: f.ownerUserId,
        id: "not-an-id",
      }),
    ).toBeNull();
    expect(
      await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
        userId: f.ownerUserId,
        prUrl: "https://github.com/vvedantb/eva/pull/999",
      }),
    ).toBeNull();

    await f.t.run(async (ctx) => {
      const at = Date.now();
      await ctx.db.patch(f.sessionId, { deletedAt: at });
      await ctx.db.patch(f.projectSessionId, { deletedAt: at });
      await ctx.db.patch(f.projectId, { archivedAt: at });
    });
    for (const id of [f.sessionId, f.projectSessionId]) {
      expect(
        await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
          userId: f.ownerUserId,
          id,
        }),
      ).toBeNull();
      expect(
        (
          await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
            userId: f.ownerUserId,
            id,
            includeDeleted: true,
          })
        )?.targetId,
      ).toBe(id);
    }
    expect(
      await f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
        userId: f.ownerUserId,
        id: f.projectId,
      }),
    ).not.toBeNull();
  });

  test("a teammate on the repo's team reaches the chat too", async () => {
    const f = await fixture();
    const teammateUserId = await f.t.run(async (ctx) => {
      const teamId = await ctx.db.insert("teams", {
        name: "Eva",
        createdBy: f.ownerUserId,
        createdAt: Date.now(),
      });
      await ctx.db.patch(f.repoId, { teamId });
      const userId = await ctx.db.insert("users", {});
      await ctx.db.insert("teamMembers", {
        teamId,
        userId,
        role: "member",
        joinedAt: Date.now(),
      });
      return userId;
    });

    const resolved = await f.t.query(
      internal.mcp.queries.resolveChatTargetForUser,
      { userId: teammateUserId, prUrl: PR_URL },
    );
    expect(resolved?.targetId).toBe(f.sessionId);
  });
});

describe("PR links the tool accepts", () => {
  test("review tails, query strings, and anchors all canonicalise", () => {
    for (const input of [
      PR_URL,
      `${PR_URL}/`,
      `${PR_URL}/files`,
      `${PR_URL}/commits/abc123`,
      `${PR_URL}?diff=split`,
      `${PR_URL}#issuecomment-1`,
      "github.com/vvedantb/eva/pull/664",
      "http://www.github.com/vvedantb/eva/pull/664",
      "  https://github.com/vvedantb/eva/pull/664  ",
    ]) {
      expect(canonicalPrUrl(input)).toBe(PR_URL);
    }
  });

  test("anything that is not a PR link is rejected rather than guessed at", () => {
    for (const input of [
      "https://github.com/vvedantb/eva",
      "https://github.com/vvedantb/eva/issues/664",
      "https://gitlab.com/vvedantb/eva/pull/664",
      "664",
      "",
    ]) {
      expect(canonicalPrUrl(input)).toBeNull();
    }
  });
});

describe("user-MCP watch resolves the live Manager Ave thread", () => {
  test("the owner’s live thread is returned, a stranger’s is not", async () => {
    const f = await fixture();
    const threadId = await f.t.run(async (ctx) =>
      ctx.db.insert("aveThreads", {
        userId: f.ownerUserId,
        updatedAt: 1,
      }),
    );
    expect(
      await f.t.query(internal._ave.threads.getLiveThreadIdForUser, {
        userId: f.ownerUserId,
      }),
    ).toBe(threadId);
    expect(
      await f.t.query(internal._ave.threads.getLiveThreadIdForUser, {
        userId: f.strangerUserId,
      }),
    ).toBeNull();
  });

  test("a reset (archived) thread is not live", async () => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      await ctx.db.insert("aveThreads", {
        userId: f.ownerUserId,
        archivedAt: 1,
        updatedAt: 1,
      });
    });
    expect(
      await f.t.query(internal._ave.threads.getLiveThreadIdForUser, {
        userId: f.ownerUserId,
      }),
    ).toBeNull();
  });

  test("a malformed user id is rejected rather than guessed at", async () => {
    const f = await fixture();
    expect(
      await f.t.query(internal._ave.threads.getLiveThreadIdForUser, {
        userId: "not-an-id",
      }),
    ).toBeNull();
  });
});

describe("MCP model picks accept the whole model catalog", () => {
  const modelArg = mcpModelArg("Test.");

  test("short Claude names, canonical ids and legacy aliases parse to the canonical model", () => {
    expect(modelArg.parse("fable")).toBe("claude:claude-fable-5-2");
    expect(modelArg.parse("sonnet")).toBe("claude:sonnet");
    expect(modelArg.parse("cursor:grok-4.5")).toBe("cursor:grok-4.5");
    expect(modelArg.parse("cursor:grok-4.6-high")).toBe("cursor:grok-4.6");
    expect(modelArg.parse("codex:gpt-6.3-astra")).toBe("codex:gpt-6.3-astra");
    expect(modelArg.parse("opencode:openai/gpt-6-astra")).toBe(
      "opencode:openai/gpt-6-astra",
    );
    expect(modelArg.parse(undefined)).toBeUndefined();
  });

  test("an unknown model fails with the list instead of running on the default", () => {
    const result = modelArg.safeParse("grok");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain("cursor:grok-4.5");
    expect(modelArg.safeParse("claude:claude-opus-9").success).toBe(false);
  });

  test("send_chat_message canonicalizes fable", () => {
    expect(normalizeAIModel("fable")).toBe("claude:claude-fable-5-2");
    expect(resolveAgentModel("fable", "cursor:grok-4.6")).toBe(
      "claude:claude-fable-5-2",
    );
  });
});
