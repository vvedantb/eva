import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";

const PAGE = { path: "/acme/web/sessions/abc", title: "Eva", timeZone: "UTC" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});
const TIMEOUT_MS = 30_000;
const OWNER = "clerk|ave-owner";
const STRANGER = "clerk|ave-stranger";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ownerUserId = await ctx.db.insert("users", { clerkId: OWNER });
    const strangerUserId = await ctx.db.insert("users", { clerkId: STRANGER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: ownerUserId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId: ownerUserId,
      title: "Fix the login bug",
      status: "active",
      numId: 7,
    });
    return { ownerUserId, strangerUserId, repoId, sessionId };
  });
  return {
    t,
    owner: t.withIdentity({ subject: OWNER }),
    stranger: t.withIdentity({ subject: STRANGER }),
    ...ids,
  };
}

async function liveThread(f: Awaited<ReturnType<typeof fixture>>) {
  return await f.t.run(async (ctx) =>
    ctx.db
      .query("aveThreads")
      .withIndex("by_user_and_archived", (q) =>
        q.eq("userId", f.ownerUserId).eq("archivedAt", undefined),
      )
      .first(),
  );
}

async function rows(f: Awaited<ReturnType<typeof fixture>>) {
  const thread = await liveThread(f);
  if (!thread) return [];
  return await f.t.run(async (ctx) =>
    ctx.db
      .query("aveMessages")
      .withIndex("by_thread", (q) => q.eq("threadId", thread._id))
      .collect(),
  );
}

describe("Manager Ave page context", () => {
  test(
    "a send names the entity on the page and keeps the selection",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, {
        content: "why does this fail?",
        clientId: "c1",
        pageContext: {
          ...PAGE,
          path: "/vvedantb/eva/sessions/7?tab=diff",
          selection: "  TypeError: x is undefined  ",
        },
      });
      const [row] = await rows(f);
      expect(row?.pageContext?.entity).toEqual({
        kind: "session",
        title: "Fix the login bug",
        status: "active",
      });
      expect(row?.pageContext?.selection).toBe("TypeError: x is undefined");
    },
    TIMEOUT_MS,
  );

  test(
    "a user without repo access gets no entity for the path",
    async () => {
      const f = await fixture();
      await f.stranger.mutation(api.ave.send, {
        content: "what is this?",
        clientId: "c1",
        pageContext: { ...PAGE, path: "/vvedantb/eva/sessions/7" },
      });
      const message = await f.t.run(async (ctx) =>
        ctx.db
          .query("aveMessages")
          .filter((q) => q.eq(q.field("userId"), f.strangerUserId))
          .first(),
      );
      expect(message?.pageContext?.path).toBe("/vvedantb/eva/sessions/7");
      expect(message?.pageContext?.entity).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});

describe("Manager Ave run state", () => {
  test(
    "a send while idle opens a thread and starts one run",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      expect(thread?.status).toBe("running");
      expect(thread?.runId).toBeDefined();
      expect((await rows(f)).map((r) => [r.role, r.content])).toEqual([
        ["user", "hi"],
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "a send while running asks for a rerun instead of a second run",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "one", clientId: "c1", pageContext: PAGE });
      const first = await liveThread(f);
      await f.owner.mutation(api.ave.send, { content: "two", clientId: "c2", pageContext: PAGE });
      const second = await liveThread(f);
      expect(second?.runId).toBe(first?.runId);
      expect(second?.runNext).toBe("rerun");
    },
    TIMEOUT_MS,
  );

  test(
    "a stale run's writes land nowhere",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread) throw new Error("no thread");
      await f.t.mutation(internal._ave.run.finishRun, {
        threadId: thread._id,
        runId: "not-the-run",
        content: "late",
        activityLog: "[]",
      });
      expect((await liveThread(f))?.status).toBe("running");
      expect(await rows(f)).toHaveLength(1);
    },
    TIMEOUT_MS,
  );

  test(
    "finishing writes the reply, then starts the requested rerun",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "one", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread?.runId) throw new Error("no run");
      const claim = await f.t.mutation(internal._ave.run.claimRun, {
        threadId: thread._id,
        runId: thread.runId,
      });
      expect(claim?.clerkUserId).toBe(OWNER);
      await f.owner.mutation(api.ave.send, { content: "two", clientId: "c2", pageContext: PAGE });
      await f.t.mutation(internal._ave.run.finishRun, {
        threadId: thread._id,
        runId: thread.runId,
        content: "done one",
        activityLog: "[]",
      });
      const after = await liveThread(f);
      expect(after?.status).toBe("running");
      expect(after?.runId).not.toBe(thread.runId);
      const reply = (await rows(f)).find((r) => r.role === "assistant");
      expect(reply?.content).toBe("done one");
      expect(reply?.finishedAt).toBeDefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a stop drops the pending rerun and idles the thread",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "one", clientId: "c1", pageContext: PAGE });
      await f.owner.mutation(api.ave.send, { content: "two", clientId: "c2", pageContext: PAGE });
      await f.owner.mutation(api.ave.cancel, {});
      const thread = await liveThread(f);
      if (!thread?.runId) throw new Error("no run");
      expect(thread.runNext).toBe("stop");
      await f.t.mutation(internal._ave.run.finishRun, {
        threadId: thread._id,
        runId: thread.runId,
        content: "Stopped.",
        activityLog: "[]",
      });
      expect((await liveThread(f))?.status).toBe("idle");
    },
    TIMEOUT_MS,
  );

  test(
    "a send after a stop stops the run, then answers the send",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "one", clientId: "c1", pageContext: PAGE });
      await f.owner.mutation(api.ave.cancel, {});
      await f.owner.mutation(api.ave.send, { content: "two", clientId: "c2", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread?.runId) throw new Error("no run");
      const progress = await f.t.mutation(internal._ave.run.publishProgress, {
        threadId: thread._id,
        runId: thread.runId,
        content: "",
        activity: "[]",
      });
      expect(progress.stop).toBe(true);
      await f.t.mutation(internal._ave.run.finishRun, {
        threadId: thread._id,
        runId: thread.runId,
        content: "Stopped.",
        activityLog: "[]",
      });
      const after = await liveThread(f);
      expect(after?.status).toBe("running");
      expect(after?.runId).not.toBe(thread.runId);
      if (!after?.runId) throw new Error("no rerun");
      const rerun = await f.t.mutation(internal._ave.run.publishProgress, {
        threadId: after._id,
        runId: after.runId,
        content: "",
        activity: "[]",
      });
      expect(rerun.stop).toBe(false);
    },
    TIMEOUT_MS,
  );

  test(
    "the watchdog reclaims a run that never finished",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread?.runId) throw new Error("no run");
      await f.t.mutation(internal._ave.run.watchdog, {
        threadId: thread._id,
        runId: thread.runId,
      });
      expect((await liveThread(f))?.status).toBe("idle");
      expect((await rows(f)).some((r) => r.isSystemAlert === true)).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "reset archives the thread and fences its run out",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      await f.owner.mutation(api.ave.reset, {});
      expect(await liveThread(f)).toBeNull();
      expect(await f.owner.query(api.ave.listMessages, {})).toEqual([]);
    },
    TIMEOUT_MS,
  );
});

describe("wake-ups and watches", () => {
  test(
    "a watched child finishing wakes Ave with a notification row",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread?.runId) throw new Error("no run");
      await f.owner.mutation(api.orchestratorWatch.setSessionWatchedBy, {
        sessionId: f.sessionId,
        aveThreadId: thread._id,
      });
      await f.t.mutation(internal.orchestratorNotify.notifyOrchestratorOfChild, {
        child: { kind: "session", sessionId: f.sessionId },
        status: "completed",
      });
      const notification = (await rows(f)).find(
        (r) => r.orchestratorNotification === true,
      );
      expect(notification?.content).toContain(
        '[agent-notification] session "Fix the login bug" (vvedantb/eva) finished: completed',
      );
      expect((await liveThread(f))?.runNext).toBe("rerun");
      const session = await f.t.run(async (ctx) => ctx.db.get(f.sessionId));
      expect(session?.watchedByAve).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a child finishing after a stop still wakes Ave",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread?.runId) throw new Error("no run");
      await f.owner.mutation(api.orchestratorWatch.setSessionWatchedBy, {
        sessionId: f.sessionId,
        aveThreadId: thread._id,
      });
      await f.owner.mutation(api.ave.cancel, {});
      await f.t.mutation(internal.orchestratorNotify.notifyOrchestratorOfChild, {
        child: { kind: "session", sessionId: f.sessionId },
        status: "completed",
      });
      await f.t.mutation(internal._ave.run.finishRun, {
        threadId: thread._id,
        runId: thread.runId,
        content: "Stopped.",
        activityLog: "[]",
      });
      const after = await liveThread(f);
      expect(after?.status).toBe("running");
      expect(after?.runId).not.toBe(thread.runId);
    },
    TIMEOUT_MS,
  );

  test(
    "a session wake-up quotes its chat's reply",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread) throw new Error("no thread");
      await f.owner.mutation(api.orchestratorWatch.setSessionWatchedBy, {
        sessionId: f.sessionId,
        aveThreadId: thread._id,
      });
      const mainChatId = await f.t.run(async (ctx) =>
        ctx.db.insert("sessionChats", {
          sessionId: f.sessionId,
          repoId: f.repoId,
          userId: f.ownerUserId,
        }),
      );
      await f.t.run(async (ctx) => {
        await ctx.db.insert("messages", {
          parentId: mainChatId,
          role: "assistant",
          content: "Main reply.",
          timestamp: Date.now(),
        });
      });
      await f.t.mutation(internal.orchestratorNotify.notifyOrchestratorOfChild, {
        child: { kind: "session", sessionId: f.sessionId, chatId: mainChatId },
        status: "completed",
      });
      await f.owner.mutation(api.orchestratorWatch.setSessionWatchedBy, {
        sessionId: f.sessionId,
        aveThreadId: thread._id,
      });
      await f.t.mutation(internal.orchestratorNotify.notifyOrchestratorOfChild, {
        child: { kind: "session", sessionId: f.sessionId },
        status: "completed",
      });
      const notifications = (await rows(f))
        .filter((r) => r.orchestratorNotification === true)
        .map((r) => r.content.split("\n\n")[1]);
      expect(notifications).toEqual(["Main reply.", "Main reply."]);
    },
    TIMEOUT_MS,
  );

  test(
    "a watched project's chat finishing wakes Ave too",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread) throw new Error("no thread");
      const projectId = await f.t.run(async (ctx) =>
        ctx.db.insert("projects", {
          repoId: f.repoId,
          userId: f.ownerUserId,
          title: "Billing revamp",
          rawInput: "revamp billing",
          updatedAt: 1,
        }),
      );
      await f.owner.mutation(api.orchestratorWatch.setProjectWatchedBy, {
        projectId,
        aveThreadId: thread._id,
      });
      await f.t.mutation(internal.orchestratorNotify.notifyOrchestratorOfChild, {
        child: { kind: "project", projectId },
        status: "completed",
      });
      const notification = (await rows(f)).find(
        (r) => r.orchestratorNotification === true,
      );
      expect(notification?.content).toContain(
        '[agent-notification] project "Billing revamp" (vvedantb/eva) finished: completed',
      );
      const project = await f.t.run(async (ctx) => ctx.db.get(projectId));
      expect(project?.watchedByAve).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a watch wakes Ave once: later turns in that chat stay silent until re-armed",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread) throw new Error("no thread");
      await f.owner.mutation(api.orchestratorWatch.setSessionWatchedBy, {
        sessionId: f.sessionId,
        aveThreadId: thread._id,
      });
      const turnEnds = async () =>
        f.t.mutation(internal.orchestratorNotify.notifyOrchestratorOfChild, {
          child: { kind: "session", sessionId: f.sessionId },
          status: "completed",
        });
      const wakeUps = async () =>
        (await rows(f)).filter((r) => r.orchestratorNotification === true)
          .length;
      await turnEnds();
      await turnEnds();
      await turnEnds();
      expect(await wakeUps()).toBe(1);
      await f.owner.mutation(api.orchestratorWatch.setSessionWatchedBy, {
        sessionId: f.sessionId,
        aveThreadId: thread._id,
      });
      await turnEnds();
      expect(await wakeUps()).toBe(2);
    },
    TIMEOUT_MS,
  );

  test(
    "a watch on a reset thread is cleared instead of waking anyone",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread) throw new Error("no thread");
      await f.owner.mutation(api.orchestratorWatch.setSessionWatchedBy, {
        sessionId: f.sessionId,
        aveThreadId: thread._id,
      });
      await f.owner.mutation(api.ave.reset, {});
      await f.t.mutation(internal.orchestratorNotify.notifyOrchestratorOfChild, {
        child: { kind: "session", sessionId: f.sessionId },
        status: "completed",
      });
      const session = await f.t.run(async (ctx) => ctx.db.get(f.sessionId));
      expect(session?.watchedByAve).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "nobody can point a watch at someone else's thread",
    async () => {
      const f = await fixture();
      await f.owner.mutation(api.ave.send, { content: "hi", clientId: "c1", pageContext: PAGE });
      const thread = await liveThread(f);
      if (!thread) throw new Error("no thread");
      const strangerSession = await f.t.run(async (ctx) => {
        const repoId = await ctx.db.insert("githubRepos", {
          owner: "someone",
          name: "else",
          installationId: 2,
          connectedBy: f.strangerUserId,
        });
        return insertStandaloneSession(ctx.db, {
          repoId,
          userId: f.strangerUserId,
          title: "Theirs",
          status: "active",
        });
      });
      await expect(
        f.stranger.mutation(api.orchestratorWatch.setSessionWatchedBy, {
          sessionId: strangerSession,
          aveThreadId: thread._id,
        }),
      ).rejects.toThrow("Not authorized");
    },
    TIMEOUT_MS,
  );
});
