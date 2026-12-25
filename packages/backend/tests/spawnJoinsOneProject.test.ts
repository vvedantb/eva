import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|spawn-joins-one-project";
const SPAWNS = 3;

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "spawn-joins-one-project",
      installationId: 1,
      connectedBy: userId,
      defaultBaseBranch: "main",
    });
    const sourceId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      createdBy: userId,
      title: "Write the ADRs",
      status: "active",
      numId: 1,
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId: sourceId,
      repoId,
      userId,
    });
    const turnId = await ctx.db.insert("turns", {
      entityId: chatId,
      sessionId: sourceId,
      streamingEntityId: String(chatId),
      state: "running",
      open: true,
      turnStartedAt: Date.now(),
      leaseExpiresAt: Date.now() + 60_000,
      leaseGeneration: 1,
      model: "claude:sonnet",
      repoId,
    });
    return { repoId, sourceId, turnId };
  });
  return { t, asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

function spawn(f: Fixture, index: number) {
  return f.asUser.mutation(api.chats.start, {
    repoId: f.repoId,
    prompt: `Write ADR ${index}`,
    model: "claude:sonnet",
    fromSessionId: f.sourceId,
  });
}

async function projectState(f: Fixture, sessionIds: Id<"sessions">[]) {
  return await f.t.run(async (ctx) => {
    const projects = await ctx.db.query("projects").collect();
    const source = await ctx.db.get(f.sourceId);
    const projectIdOf = async (sessionId: Id<"sessions">) => {
      const session = await ctx.db.get(sessionId);
      return session?.projectId ?? null;
    };
    return {
      projectIds: projects.map((project) => project._id),
      source,
      sourceProjectId: await projectIdOf(f.sourceId),
      spawnedProjectIds: await Promise.all(sessionIds.map(projectIdOf)),
    };
  });
}

describe("spawns from one standalone session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test(
    "concurrent spawns mid-turn share one project",
    async () => {
      const f = await fixture();
      const spawned = await Promise.all(
        Array.from({ length: SPAWNS }, (_, index) => spawn(f, index + 1)),
      );
      const sessionIds = spawned.map((created) => created.sessionId);

      const state = await projectState(f, sessionIds);
      expect(state.projectIds).toHaveLength(1);
      const [projectId] = state.projectIds;
      expect(state.spawnedProjectIds).toEqual(sessionIds.map(() => projectId));
      expect(state.source?.projectId).toBeUndefined();
      expect(state.source?.groupingProjectId).toBe(projectId);
    },
    TIMEOUT_MS,
  );

  test(
    "the source joins the same project once idle, and later spawns follow it",
    async () => {
      const f = await fixture();
      const first = await spawn(f, 1);
      const [projectId] = (await projectState(f, [first.sessionId])).projectIds;
      if (!projectId) throw new Error("First spawn created no project");

      await f.t.run(async (ctx) => {
        await ctx.db.patch(f.turnId, { open: false, state: "done" });
      });
      await f.t.mutation(internal._sessions.groupIntoProject.addSessionWhenIdle, {
        sessionId: f.sourceId,
        projectId,
        attempt: 0,
      });
      const second = await spawn(f, 2);

      const state = await projectState(f, [first.sessionId, second.sessionId]);
      expect(state.projectIds).toEqual([projectId]);
      expect(state.sourceProjectId).toBe(projectId);
      expect(state.spawnedProjectIds).toEqual([projectId, projectId]);
      expect(state.source?.groupingProjectId).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a source whose turn runs for over an hour is still waited for",
    async () => {
      const f = await fixture();
      const first = await spawn(f, 1);
      const [projectId] = (await projectState(f, [first.sessionId])).projectIds;
      if (!projectId) throw new Error("First spawn created no project");
      const waits = () =>
        f.t.run(async (ctx) => {
          const jobs = await ctx.db.system.query("_scheduled_functions").collect();
          return jobs.filter((job) => job.name.includes("addSessionWhenIdle")).length;
        });

      const before = await waits();
      await f.t.mutation(internal._sessions.groupIntoProject.addSessionWhenIdle, {
        sessionId: f.sourceId,
        projectId,
        attempt: 120,
      });
      expect(await waits()).toBe(before + 1);
    },
    TIMEOUT_MS,
  );
});
