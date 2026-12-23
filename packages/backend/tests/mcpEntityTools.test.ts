import { convexTest } from "convex-test";
import { tempId } from "@vvedantb/server";
import { exportJWK, generateKeyPair } from "jose";
import { z } from "zod";
import { afterEach, beforeEach, describe, expect, spyOn, test, vi } from "bun:test";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { recordPullRequest } from "../convex/_pullRequests/store";
import { findOpenTurn } from "../convex/_chat/turnStore";
import { decideSandboxStartPlan } from "../convex/mcp/orchestratorDelivery";
import { modules } from "./_helpers/convexModules";
import type { Doc, Id } from "../convex/_generated/dataModel";
import type { MutationCtx } from "../convex/_generated/server";
import { applyProjectPreviewSandbox } from "../convex/mcp/projectPreviewTarget";
import { withSelfDefault } from "../convex/mcp/entityRef";
import { chatPreviewWakeKind } from "@eva/shared";
import {
  coordinatorPreviewRefusal,
  projectCallerOf,
} from "../convex/mcp/projectScope";
import { COORDINATOR_RULES } from "../convex/_sessions/coordinatorRules";


const OWNER_CLERK_ID = "clerk|entity-tools-owner";
const PROJECT_SESSION_PR_URL = "https://github.com/vvedantb/eva/pull/701";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout"] }));
afterEach(() => vi.useRealTimers());

function insertSession(
  ctx: MutationCtx,
  row: {
    repoId: Id<"githubRepos">;
    userId: Id<"users">;
    title: string;
    status: Doc<"sessions">["status"];
    numId: number;
    workStatus: Doc<"sessions">["workStatus"];
    updatedAt?: number;
    branchName?: string;
    projectId?: Id<"projects">;
  },
) {
  return ctx.db.insert("sessions", { ...row, createdBy: row.userId });
}

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const ownerUserId = await ctx.db.insert("users", {
      clerkId: OWNER_CLERK_ID,
    });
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
      status: "active",
      workStatus: "in_progress",
      numId: 11,
      updatedAt: now - 1_000,
      branchName: "eva/session-login",
    });
    await ctx.db.insert("turns", {
      entityId: sessionId,
      streamingEntityId: String(sessionId),
      state: "running",
      open: true,
      turnStartedAt: now,
      leaseExpiresAt: now + 120_000,
      leaseGeneration: 1,
      model: "claude:sonnet",
      repoId,
      workflowId: "wf_session",
    });
    const closedSessionId = await insertSession(ctx, {
      repoId,
      userId: ownerUserId,
      title: "Old work",
      status: "closed",
      workStatus: "todo",
      numId: 12,
      updatedAt: now - 5_000,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId: ownerUserId,
      title: "Billing revamp",
      rawInput: "revamp billing",
      numId: 31,
      updatedAt: now - 3_000,
    });
    const projectSessionId = await insertSession(ctx, {
      repoId,
      userId: ownerUserId,
      title: "Bump the deps",
      status: "active",
      workStatus: "in_progress",
      numId: 21,
      updatedAt: now - 2_000,
      projectId,
    });
    await recordPullRequest(ctx, {
      owner: { kind: "session", sessionId: projectSessionId },
      repoId,
      prUrl: PROJECT_SESSION_PR_URL,
      state: "draft",
      primary: true,
      origin: "eva",
    });
    await ctx.db.patch(projectSessionId, { prUrl: PROJECT_SESSION_PR_URL });
    const strangerSessionId = await insertSession(ctx, {
      repoId: otherRepoId,
      userId: strangerUserId,
      title: "Not yours",
      status: "active",
      workStatus: "in_progress",
      numId: 1,
    });

    return {
      ownerUserId,
      strangerUserId,
      repoId,
      otherRepoId,
      sessionId,
      closedSessionId,
      projectSessionId,
      projectId,
      strangerSessionId,
    };
  });
  return { t, ...ids };
}

function listFor(
  f: Awaited<ReturnType<typeof fixture>>,
  args: {
    userId?: string;
    repoIds?: string[];
    kind?: "session" | "project";
    status?: string;
    limit?: number;
  } = {},
) {
  return f.t.query(internal.mcp.queries.listEntitiesForUser, {
    userId: args.userId ?? f.ownerUserId,
    repoIds: args.repoIds ?? [f.repoId],
    kind: args.kind,
    status: args.status,
    limit: args.limit ?? 25,
  });
}

describe("list_entities returns what the caller can already open", () => {
  test("sessions, project sessions and projects come back, most recently updated first", async () => {
    const f = await fixture();
    const { entities, truncated } = await listFor(f);

    expect(truncated).toBe(false);
    expect(entities.map((entity) => entity.id)).toEqual([
      f.sessionId,
      f.projectSessionId,
      f.projectId,
      f.closedSessionId,
    ]);
    expect(entities.map((entity) => entity.kind)).toEqual([
      "session",
      "session",
      "project",
      "session",
    ]);
    for (const entity of entities) {
      expect(entity.repoOwner).toBe("vvedantb");
      expect(entity.repoName).toBe("eva");
    }
  });

  test("each row carries the sandbox state and the turn-in-flight flag", async () => {
    const f = await fixture();
    const { entities } = await listFor(f);
    const byId = new Map(entities.map((entity) => [entity.id, entity]));

    expect(byId.get(f.sessionId)?.status).toBe("in_progress");
    expect(byId.get(f.sessionId)?.sandboxStatus).toBe("active");
    expect(byId.get(f.sessionId)?.isExecuting).toBe(true);

    expect(byId.get(f.projectSessionId)?.status).toBe("in_progress");
    expect(byId.get(f.projectSessionId)?.sandboxStatus).toBe("active");
    expect(byId.get(f.projectSessionId)?.isExecuting).toBe(false);
    expect(byId.get(f.projectSessionId)?.projectId).toBe(f.projectId);
    expect(byId.get(f.projectSessionId)?.projectNumId).toBe(31);

    expect(byId.get(f.projectId)?.status).toBe("in_progress");
    expect(byId.get(f.projectId)?.sandboxStatus).toBe("closed");
  });

  test("a project session reports the PR its run opened", async () => {
    const f = await fixture();
    const { entities } = await listFor(f, { status: "in_progress" });
    expect(entities.find((entity) => entity.id === f.projectSessionId)?.prUrl).toBe(PROJECT_SESSION_PR_URL);
  });

  test("kind narrows to one surface", async () => {
    const f = await fixture();
    for (const kind of ["session", "project"] as const) {
      const { entities } = await listFor(f, { kind });
      expect(entities.every((entity) => entity.kind === kind)).toBe(true);
      expect(entities.length).toBeGreaterThan(0);
    }
  });

  test("status filters against each surface's own vocabulary", async () => {
    const f = await fixture();

    expect(
      (await listFor(f, { status: "closed" })).entities.map((e) => e.id),
    ).toEqual([f.closedSessionId]);
    expect(
      (await listFor(f, { status: "in_progress" })).entities.map((e) => e.id),
    ).toEqual([f.sessionId, f.projectSessionId, f.projectId]);
    expect(
      (await listFor(f, { status: "in_progress", kind: "project" })).entities.map(
        (e) => e.id,
      ),
    ).toEqual([f.projectId]);
    expect(
      (await listFor(f, { status: "done", kind: "project" })).entities,
    ).toEqual([]);

    expect(
      (await listFor(f, { status: "active", kind: "project" })).entities,
    ).toEqual([]);
    expect((await listFor(f, { status: "nonsense" })).entities).toEqual([]);
  });

  test("limit caps the page and says so", async () => {
    const f = await fixture();
    const { entities, truncated } = await listFor(f, { limit: 2 });
    expect(entities.map((entity) => entity.id)).toEqual([
      f.sessionId,
      f.projectSessionId,
    ]);
    expect(truncated).toBe(true);
  });

  test("deleted sessions and archived projects are not listed", async () => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      const at = Date.now();
      await ctx.db.patch(f.sessionId, { deletedAt: at });
      await ctx.db.patch(f.projectSessionId, { deletedAt: at });
      await ctx.db.patch(f.projectId, { archivedAt: at });
    });

    const ids = (await listFor(f)).entities.map((entity) => entity.id);
    expect(ids).toEqual([f.closedSessionId]);
    expect((await listFor(f, { status: "in_progress" })).entities).toEqual([]);
  });
});

describe("list_entities never leaks another user's work", () => {
  test("naming a repo the caller cannot reach returns nothing", async () => {
    const f = await fixture();
    const { entities } = await listFor(f, { repoIds: [f.otherRepoId] });
    expect(entities).toEqual([]);
  });

  test("an unreachable repo is dropped from a mixed scan, not the whole page", async () => {
    const f = await fixture();
    const { entities } = await listFor(f, {
      repoIds: [f.repoId, f.otherRepoId],
    });
    expect(entities.map((entity) => entity.id)).not.toContain(
      f.strangerSessionId,
    );
    expect(entities.length).toBe(4);
  });

  test("a bogus or malformed user id lists nothing", async () => {
    const f = await fixture();
    expect(await listFor(f, { userId: "not-an-id" })).toEqual({
      entities: [],
      truncated: false,
    });
  });

  test("a teammate on the repo's team sees the same page", async () => {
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

    const { entities } = await listFor(f, { userId: teammateUserId });
    expect(entities.map((entity) => entity.id)).toContain(f.projectSessionId);
  });
});

describe("start_sandbox and stop_sandbox drive the Eva Start/Stop buttons", () => {
  test("only an active sandbox is ready; an in-flight one is waited on", () => {
    expect(decideSandboxStartPlan("active")).toBe("run");
    expect(decideSandboxStartPlan("starting")).toBe("wait");
    expect(decideSandboxStartPlan("stopping")).toBe("wait");
    expect(decideSandboxStartPlan("closed")).toBe("start");
    expect(decideSandboxStartPlan(undefined)).toBe("start");
  });

  test("a session running a daemon continuation counts as executing", async () => {
    const f = await fixture();
    const loopingSessionId = await f.t.run(async (ctx) => {
      const sessionId = await insertSession(ctx, {
        repoId: f.repoId,
        userId: f.ownerUserId,
        title: "Looping",
        status: "active",
        workStatus: "in_progress",
        numId: 13,
      });
      await ctx.db.insert("turns", {
        entityId: sessionId,
        streamingEntityId: String(sessionId),
        state: "running",
        open: true,
        turnStartedAt: Date.now(),
        leaseExpiresAt: Date.now() + 120_000,
        leaseGeneration: 1,
        model: "claude:sonnet",
        repoId: f.repoId,
      });
      return sessionId;
    });

    expect(
      await f.t.query(internal.mcp.queries.entityIsExecuting, {
        kind: "session",
        id: loopingSessionId,
      }),
    ).toBe(true);
    expect(
      await f.t.query(internal.mcp.queries.entityIsExecuting, {
        kind: "session",
        id: f.closedSessionId,
      }),
    ).toBe(false);
    const listed = (await listFor(f)).entities.find(
      (entity) => entity.id === loopingSessionId,
    );
    expect(listed?.isExecuting).toBe(true);
  });

  test("a project session reports its run; a project only its coordinator chat", async () => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      const session = await ctx.db.get(f.projectSessionId);
      if (!session) throw new Error("project session missing");
      await ctx.db.insert("turns", {
        entityId: f.projectSessionId,
        sessionId: f.projectSessionId,
        streamingEntityId: String(f.projectSessionId),
        state: "running",
        open: true,
        turnStartedAt: Date.now(),
        leaseExpiresAt: Date.now() + 120_000,
        leaseGeneration: 1,
        model: "claude:sonnet",
        repoId: session.repoId,
        taskRun: { mode: "implementation" },
      });
    });

    expect(
      await f.t.query(internal.mcp.queries.entityIsExecuting, {
        kind: "session",
        id: f.projectSessionId,
      }),
    ).toBe(true);
    expect(
      await f.t.query(internal.mcp.queries.entityIsExecuting, {
        kind: "project",
        id: f.projectId,
      }),
    ).toBe(false);
  });
});

describe("cancel_queued_message only touches the queue", () => {
  async function queueFixture() {
    const f = await fixture();
    const queuedIds = await f.t.run(async (ctx) => {
      const now = Date.now();
      const first = await ctx.db.insert("queuedMessages", {
        parentId: f.sessionId,
        content: "first follow-up",
        createdAt: now,
        order: 0,
        userId: f.ownerUserId,
      });
      const second = await ctx.db.insert("queuedMessages", {
        parentId: f.sessionId,
        content: "second follow-up",
        createdAt: now + 1,
        order: 1,
        userId: f.ownerUserId,
      });
      return [first, second];
    });
    return { ...f, queuedIds };
  }

  test("removing one queued message leaves the rest and the running turn alone", async () => {
    const f = await queueFixture();
    const asOwner = f.t.withIdentity({ subject: OWNER_CLERK_ID });

    await asOwner.mutation(api.queuedMessages.remove, { id: f.queuedIds[0] });

    const remaining = await asOwner.query(api.queuedMessages.listByParent, {
      parentId: f.sessionId,
    });
    expect(remaining.map((message) => message._id)).toEqual([f.queuedIds[1]]);

    const turn = await f.t.run(async (ctx) => findOpenTurn(ctx, f.sessionId));
    expect(turn?.workflowId).toBe("wf_session");
  });

  test("a message that started before the cancel landed is not reported as cancelled", async () => {
    const f = await queueFixture();
    const asOwner = f.t.withIdentity({ subject: OWNER_CLERK_ID });
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    stubEnv("SANDBOX_JWT_PRIVATE_KEY", JSON.stringify(await exportJWK(privateKey)));
    stubEnv("CONVEX_SITE_URL", "https://eva.test");
    const removal = z.object({ args: z.object({ id: z.string() }) });
    const convexApi = spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(
        async (_url: RequestInfo | URL, init?: RequestInit) => {
          const body = JSON.parse(String(init?.body));
          if (body.path === "queuedMessages:listByParent") {
            const value = await asOwner.query(api.queuedMessages.listByParent, {
              parentId: f.sessionId,
            });
            return Response.json({ status: "success", value });
          }
          await f.t.run(async (ctx) => {
            if (await ctx.db.get(f.queuedIds[0])) await ctx.db.delete(f.queuedIds[0]);
          });
          const id = f.queuedIds.find((queued) => queued === removal.parse(body).args.id);
          if (!id) throw new Error("Unknown queued message");
          const value = await asOwner.mutation(api.queuedMessages.remove, { id });
          return Response.json({ status: "success", value });
        },
        { preconnect: fetch.preconnect },
      ),
    );
    try {
      const result = await f.t.action(internal.mcp.nodeActions.mcpCancelQueuedMessages, {
        clerkUserId: OWNER_CLERK_ID,
        id: f.sessionId,
        all: true,
      });
      expect(result.cancelled.map((message) => message.id)).toEqual([f.queuedIds[1]]);
    } finally {
      convexApi.mockRestore();
      unstubAllEnvs();
    }
  });

  test("clearing every pending message empties the queue", async () => {
    const f = await queueFixture();
    const asOwner = f.t.withIdentity({ subject: OWNER_CLERK_ID });

    for (const id of f.queuedIds) {
      await asOwner.mutation(api.queuedMessages.remove, { id });
    }

    expect(
      await asOwner.query(api.queuedMessages.listByParent, {
        parentId: f.sessionId,
      }),
    ).toEqual([]);
  });

  test("a user with no access to the repo cannot cancel or even see the queue", async () => {
    const f = await queueFixture();
    const strangerClerkId = "clerk|entity-tools-stranger";
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.strangerUserId, { clerkId: strangerClerkId });
    });
    const asStranger = f.t.withIdentity({ subject: strangerClerkId });

    await expect(
      asStranger.mutation(api.queuedMessages.remove, { id: f.queuedIds[0] }),
    ).rejects.toThrow(/Not authorized/);
    expect(
      await asStranger.query(api.queuedMessages.listByParent, {
        parentId: f.sessionId,
      }),
    ).toEqual([]);

    const survivors = await f.t.run(async (ctx) =>
      ctx.db
        .query("queuedMessages")
        .withIndex("by_parent_and_order", (q) => q.eq("parentId", f.sessionId))
        .collect(),
    );
    expect(survivors).toHaveLength(2);
  });
});

describe("get_preview_url can find the running app behind a chat", () => {
  async function resolve(
    f: Awaited<ReturnType<typeof fixture>>,
    kind: "session" | "project",
    id: string,
  ) {
    return f.t.query(internal.mcp.queries.resolveChatTargetForUser, {
      userId: f.ownerUserId,
      kind,
      id,
    });
  }

  test("a resolved chat carries its sandbox, its VM state and its dev port", async () => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.repoId, { devPort: 3000 });
      await ctx.db.patch(f.sessionId, {
        sandboxId: "sbx_session",
        devPort: 5173,
      });
      await ctx.db.patch(f.projectSessionId, { sandboxId: "sbx_task" });
    });

    const session = await resolve(f, "session", f.sessionId);
    expect(session?.sandboxStatus).toBe("active");
    expect(session?.sandboxId).toBe("sbx_session");
    expect(session?.devPort).toBe(5173);

    const task = await resolve(f, "session", f.projectSessionId);
    expect(task?.sandboxStatus).toBe("active");
    expect(task?.sandboxId).toBe("sbx_task");
    expect(task?.devPort).toBe(3000);

    const project = await resolve(f, "project", f.projectId);
    expect(project?.sandboxStatus).toBe("closed");
    expect(project?.sandboxId).toBeUndefined();
  });
});

describe("get_preview_url defaults to the project preview for a coordinator", () => {
  const coordinator = {
    clerkUserId: "clerk|coordinator",
    owner: { kind: "project" as const, projectId: "project_1" },
  };

  test("no target resolves to the project", () => {
    expect(withSelfDefault({}, coordinator)).toEqual({
      id: "project_1",
      kind: "project",
    });
  });

  test("a path or repo name alone still resolves to the project", () => {
    expect(withSelfDefault({ repoName: "eva" }, coordinator)).toMatchObject({
      id: "project_1",
      kind: "project",
    });
  });

  test("a named session resolves to the session (the refusal then applies)", () => {
    const ref = { kind: "session" as const, numId: 142, repoName: "eva" };
    expect(withSelfDefault(ref, coordinator)).toEqual(ref);
    expect(withSelfDefault({ id: "session_1" }, coordinator)).toEqual({
      id: "session_1",
    });
  });

  test("the coordinator rules ban task preview links and say how to open one", () => {
    expect(COORDINATOR_RULES).toContain(
      "Preview links in this chat are always the project preview",
    );
    expect(COORDINATOR_RULES).toContain("Never send a task's preview link");
    expect(COORDINATOR_RULES).toContain(
      "open the task's tab in the project, then its Preview tab",
    );
  });

  test("a coordinator is refused a project session's preview, with guidance", () => {
    const caller = projectCallerOf(coordinator.owner);
    const refusal = coordinatorPreviewRefusal(caller, {
      kind: "session",
      projectId: "project_1",
    });
    expect(refusal).toContain("Link the project preview instead");
    expect(refusal).toContain("then its Preview tab");
  });

  test("a coordinator still gets the project and standalone session links", () => {
    const caller = projectCallerOf(coordinator.owner);
    expect(coordinatorPreviewRefusal(caller, { kind: "project" })).toBeNull();
    expect(coordinatorPreviewRefusal(caller, { kind: "session" })).toBeNull();
  });

  test("other callers still get project session links", () => {
    const child = projectCallerOf({
      kind: "session",
      sessionId: "session_1",
      projectId: "project_1",
    });
    const projectSession = { kind: "session" as const, projectId: "project_1" };
    expect(coordinatorPreviewRefusal(child, projectSession)).toBeNull();
    expect(coordinatorPreviewRefusal(undefined, projectSession)).toBeNull();
  });
});

describe("applyProjectPreviewSandbox", () => {
  const base = {
    kind: "project" as const,
    targetId: "p1",
    title: "t",
    status: "in_progress",
    repoId: tempId("githubRepos"),
    repoOwner: "o",
    repoName: "n",
    sandboxStatus: "active",
    sandboxId: "coordinator-sandbox",
    devPort: 3000,
  };

  test("uses the preview session sandbox, not the coordinator's", () => {
    const out = applyProjectPreviewSandbox(base, {
      status: "active",
      sandboxId: "preview-sandbox",
      devPort: 5173,
    });
    expect(out.sandboxId).toBe("preview-sandbox");
    expect(out.devPort).toBe(5173);
    expect(out.sandboxStatus).toBe("active");
  });

  test("no preview session means no sandbox", () => {
    const out = applyProjectPreviewSandbox(base, null);
    expect(out.sandboxId).toBeUndefined();
    expect(out.sandboxStatus).toBe("closed");
  });
});

describe("a project chat's preview link", () => {
  test("wakes the project preview, not the coordinator's sandbox", async () => {
    const f = await fixture();
    const target = await f.t.query(internal.sandboxWake.resolveTarget, {
      kind: chatPreviewWakeKind("project"),
      id: f.projectId,
    });
    expect(target).toEqual({ kind: "projectPreview", projectId: f.projectId });
  });

  test("an old /p/project/ link also wakes the project preview", async () => {
    const f = await fixture();
    const target = await f.t.query(internal.sandboxWake.resolveTarget, {
      kind: "project",
      id: f.projectId,
    });
    expect(target).toEqual({ kind: "projectPreview", projectId: f.projectId });
  });
});
