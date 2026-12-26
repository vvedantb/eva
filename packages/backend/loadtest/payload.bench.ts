import { expect, test } from "bun:test";
import workflow from "@convex-dev/workflow/test";
import { transcriptOpenArgs } from "@eva/shared/chatTranscript";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import { DAILY_STANDUP_KEY } from "../convex/_automationEvents/labels";
import { insertLog } from "../convex/_logs/resultEvents";
import { loadProjectTaskRows } from "../convex/_projects/taskTable";
import { readHandoffHistory } from "../convex/_shared/modelHandoff";
import schema from "../convex/schema";
import { modules } from "../tests/_helpers/convexModules";

declare global {
  var Convex: {
    readonly syscall: (op: string, args: string) => string;
    readonly asyncSyscall: (op: string, args: string) => Promise<string>;
    readonly jsSyscall: (op: string, args: object) => Promise<object>;
  };
}

const kib = (value: unknown) =>
  Buffer.byteLength(JSON.stringify(value) ?? "") / 1024;

function check(name: string, size: number, limit: number) {
  console.log(`Payload benchmark ${name}: ${size.toFixed(2)} KiB, limit ${limit} KiB`);
  expect(size, name).toBeLessThan(limit);
}

type Row = { _id: string };
type ReadResult = { value?: Row | null; page?: Row[] } & Partial<Row>;

async function readsOf<T>(run: () => Promise<T>) {
  const previous = globalThis.Convex;
  const read: Row[] = [];
  const record = (syscall: typeof previous.asyncSyscall) => async (op: string, args: string) => {
    const json = await syscall(op, args);
    if (op === "1.0/get" || op === "1.0/queryStreamNext" || op === "1.0/queryPage") {
      const result: ReadResult | null = JSON.parse(json);
      const rows = result?.page ?? [op === "1.0/get" ? result : result?.value];
      for (const row of rows) if (row?._id) read.push({ ...row, _id: row._id });
    }
    return json;
  };
  globalThis.Convex = {
    get syscall() {
      return previous.syscall;
    },
    get asyncSyscall() {
      return record(previous.asyncSyscall);
    },
    get jsSyscall() {
      return previous.jsSyscall;
    },
  };
  try {
    const result = await run();
    return {
      result,
      kib: read.reduce((total, row) => total + kib(row), 0),
      rows: (table: string) =>
        read.filter(({ _id }) => {
          const semicolon = _id.lastIndexOf(";");
          const start = semicolon >= 0 ? semicolon + 1 : (/^[0-9]+/.exec(_id)?.[0].length ?? 0);
          return _id.slice(start) === table;
        }).length,
    };
  } finally {
    globalThis.Convex = previous;
  }
}

function checkRows(name: string, rows: number, limit: number) {
  console.log(`Read benchmark ${name}: ${rows} rows, limit ${limit}`);
  expect(rows, name).toBeGreaterThan(0);
  expect(rows, name).toBeLessThanOrEqual(limit);
}

async function fixture() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  const subject = "payload-benchmark";
  const ids = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: subject });
    const repoId = await db.insert("githubRepos", {
      owner: "bench", name: "payload", installationId: 1, connectedBy: userId,
    });
    const sessionId = await db.insert("sessions", {
      userId, repoId, title: "Payload", status: "active",
    });
    const chatId = await db.insert("sessionChats", { sessionId, repoId, userId });
    return { userId, repoId, sessionId, chatId };
  });
  return { t, user: t.withIdentity({ subject }), ...ids };
}

const MODEL = "claude:opus";
const STEP_LOG = JSON.stringify(
  Array.from({ length: 20 }, (_, n) => ({
    type: "bash", label: `Step ${n}`, status: "complete", output: { text: "o".repeat(1024) },
  })),
);

async function longChatFixture() {
  const f = await fixture();
  await f.t.run(async ({ db }) => {
    for (let n = 0; n < 40; n++) {
      await db.insert("messages", {
        parentId: f.chatId, role: "user", userId: f.userId, content: `Ask ${n}`, model: MODEL, timestamp: 0,
      });
      await db.insert("messages", {
        parentId: f.chatId, role: "assistant", content: `Answer ${n}`, model: MODEL, timestamp: 0,
        finishedAt: 1, activityLog: STEP_LOG,
      });
    }
    for (const row of await db.query("messages").take(80)) {
      await db.patch(row._id, { timestamp: row._creationTime });
    }
  });
  return f;
}

test("one new step in a long turn sends and writes only the newest steps", async () => {
  const { t, user, chatId } = await fixture();
  const rows = async () => {
    const docs = await t.run(async ({ db }) => [
      ...(await db.query("streamingActivity").take(1000)),
      ...(await db.query("streamingActivityChunks").take(1000)),
    ]);
    return new Map(docs.map((doc) => [String(doc._id), JSON.stringify(doc)]));
  };
  const steps: { type: string; label: string; output: string }[] = [];
  const seen = new Set<string>();
  let before = await rows();
  let sent = 0;
  let written = 0;
  for (let n = 0; n < 100; n++) {
    steps.push({ type: "tool", label: `Step ${n}`, output: "o".repeat(1024) });
    await t.mutation(internal.streaming.internalSet, {
      entityId: chatId,
      currentActivity: JSON.stringify(steps),
      currentContent: "Working on it",
    });
    const live = await user.query(api.streaming.live, { entityId: chatId });
    if (!live) throw new Error("The live turn is not readable");
    let size = kib(live);
    for (const chunkId of live.chunkIds) {
      if (seen.has(chunkId)) continue;
      seen.add(chunkId);
      size += kib(await user.query(api.streaming.steps, { chunkId }));
    }
    const after = await rows();
    const changed = [...after].filter(([id, row]) => before.get(id) !== row);
    before = after;
    sent = Math.max(sent, size);
    written = Math.max(written, Buffer.byteLength(changed.map(([, row]) => row).join("")) / 1024);
  }
  expect(seen.size).toBeGreaterThan(5);
  expect(kib(steps)).toBeGreaterThan(100);
  check("largest live update sent", sent, 11);
  check("largest live update written", written, 12);
});

test("the context meter returns totals, not the run logs", async () => {
  const { t, user, repoId, chatId } = await fixture();
  await t.run(async ({ db }) => {
    for (let n = 0; n < 40; n++) {
      await insertLog(db, {
        entityType: "session", entityId: chatId, entityTitle: "Payload", repoId,
        rawResultEvent: JSON.stringify({
          type: "result", total_cost_usd: 1, result: "r".repeat(50 * 1024),
          usage: { input_tokens: 10, output_tokens: 5 },
          modelUsage: { "claude-opus-5-6": { inputTokens: 10, outputTokens: 5, contextWindow: 200000 } },
        }),
      });
    }
  });
  const usage = await user.query(api.logs.contextUsage, {
    repoId, scope: { kind: "chat", entityId: chatId },
  });
  expect(usage?.costs.totalUSD).toBe(40);
  check("context meter", kib(usage), 1);
});

test("the tag picker returns tag names, not the sessions", async () => {
  const { t, user, userId, repoId } = await fixture();
  await t.run(async ({ db }) => {
    for (let n = 0; n < 500; n++) {
      await db.insert("sessions", {
        repoId, userId, createdBy: userId, status: "closed", workStatus: "todo",
        title: `Task ${n}`, description: "d".repeat(4096), tags: [`tag-${n % 20}`],
        createdAt: n, updatedAt: n,
      });
    }
  });
  const tags = await user.query(api.sessions.listTags, { repoId });
  expect(tags).toHaveLength(20);
  check("tag picker", kib(tags), 1);
});

test("opening a long chat reads one screen and sends no folded steps", async () => {
  const { user, chatId } = await longChatFixture();
  const open = await readsOf(() =>
    user.query(api.messages.listByParent, transcriptOpenArgs(chatId, Date.now() + 120_000)),
  );
  expect(open.result.at(-1)?.content).toBe("Answer 39");
  expect(open.result.at(-1)?.stepsFolded).toBe(true);
  checkRows("chat open", open.rows("messages"), 10);
  check("chat open sent", kib(open.result), 3);
});

test("a chat question stops at the message that answers it", async () => {
  const { t, user, userId, chatId, sessionId } = await longChatFixture();

  const target = await readsOf(() =>
    user.query(api.composerPredictionContext.getPredictionTarget, { parentId: chatId }),
  );
  expect(target.result).not.toBeNull();
  checkRows("composer prediction", target.rows("messages"), 1);

  const preview = await readsOf(() =>
    user.query(api.sessions.getFirstMessagePreview, { id: sessionId }),
  );
  expect(preview.result).toBe("Ask 0");
  checkRows("chat hover preview", preview.rows("messages"), 1);

  const none = await readsOf(() => user.query(api.previewComments.list, { chatId }));
  expect(none.result).toEqual([]);
  expect(none.rows("messages")).toBe(0);
  check("preview comments with none posted, read", none.kib, 1);

  await t.run(({ db }) => db.insert("queuedMessages", {
    parentId: chatId, userId, content: "Comment", createdAt: 1, annotation: { element: "button", pagePath: "/" },
  }));
  const waiting = await readsOf(() => user.query(api.previewComments.list, { chatId }));
  expect(waiting.result).toHaveLength(1);
  checkRows("preview comments with one queued", waiting.rows("messages"), 1);

  const prompt = await readsOf(() =>
    t.run((ctx) => readHandoffHistory(ctx, chatId, { kind: "prompt", incomingModel: MODEL })),
  );
  checkRows("model handoff for a prompt", prompt.rows("messages"), 4);
});

test("sending in a long chat does not read its history", async () => {
  const { user, chatId } = await longChatFixture();
  const send = await readsOf(() =>
    user.mutation(api.chats.send, { target: chatId, message: "Next", timeZone: "UTC" }),
  );
  checkRows("chat send", send.rows("messages"), 20);
  check("chat send read", send.kib, 190);
});

test("the task table reads one reply for each task", async () => {
  const { t, userId, repoId } = await fixture();
  const projectId = await t.run(async ({ db }) => {
    const id = await db.insert("projects", { userId, repoId, title: "Project", rawInput: "Project" });
    const sessionId = await db.insert("sessions", {
      userId, repoId, projectId: id, title: "Task", status: "closed", createdBy: userId,
      workStatus: "in_progress", approvedAt: 1, prState: "open",
    });
    const parentId = await db.insert("sessionChats", { sessionId, repoId, userId });
    for (let n = 0; n < 30; n++) {
      await db.insert("messages", {
        parentId, role: "assistant", content: `Answer ${n}`, timestamp: n, finishedAt: 1, activityLog: STEP_LOG,
      });
    }
    return id;
  });
  const table = await readsOf(() =>
    t.run(async ({ db }) => {
      const project = await db.get(projectId);
      if (!project) throw new Error("Project not seeded");
      return await loadProjectTaskRows(db, project, undefined);
    }),
  );
  expect(JSON.stringify(table.result)).toContain("Answer 29");
  checkRows("task table", table.rows("messages"), 1);
});

test("the standup badge reads one run", async () => {
  const { t, user, userId, repoId } = await fixture();
  await t.run(async ({ db }) => {
    const automationId = await db.insert("automations", {
      repoId, title: "Daily standup", description: "", cronSchedule: "0 9 * * *", enabled: true,
      systemKey: DAILY_STANDUP_KEY, createdBy: userId, createdAt: 1, updatedAt: 1,
    });
    for (let n = 1; n <= 40; n++) {
      await db.insert("automationRuns", {
        automationId, repoId, status: "success", resultSummary: "Done", startedAt: n, finishedAt: n, acknowledged: false,
      });
    }
  });
  const badge = await readsOf(() => user.query(api.today.standupStatus, { repoId }));
  expect(badge.result.unreadAt).toBe(40);
  checkRows("standup badge", badge.rows("automationRuns"), 1);
});

test("the / menu sends only what it shows", async () => {
  const { t, user, repoId } = await fixture();
  await t.run(async ({ db }) => {
    for (let n = 0; n < 100; n++) {
      await db.insert("repoSkills", {
        repoId, title: `skill-${n}`, description: "d".repeat(200), createdAt: 1, available: n < 50,
        sourcePath: `.claude/skills/skill-${n}/SKILL.md`, sourceSha: "a".repeat(40), lastSyncedAt: 1,
      });
    }
  });
  const skills = await user.query(api.repoSkills.listForPicker, { repoId });
  expect(skills).toHaveLength(50);
  check("/ menu, each skill", kib(skills) / 50, 0.34);
});

test("the Inbox reads at most three rows for each running turn", async () => {
  const { t, user, userId, repoId } = await fixture();
  await t.run(async ({ db }) => {
    for (let n = 0; n < 50; n++) {
      const sessionId = await db.insert("sessions", {
        userId, repoId, title: `Running ${n}`, status: "active", workStatus: "in_progress",
      });
      const chatId = await db.insert("sessionChats", { sessionId, repoId, userId });
      await db.insert("turns", {
        entityId: chatId, sessionId, streamingEntityId: String(chatId), repoId, model: MODEL,
        state: "running", open: true, turnStartedAt: 1, leaseExpiresAt: 2, leaseGeneration: 1,
      });
      await db.insert("messages", {
        parentId: chatId, role: "assistant", content: "Working", timestamp: 1, activityLog: STEP_LOG,
      });
    }
  });
  const inbox = await readsOf(() => user.query(api.needsYou.list, {}));
  expect(inbox.result).toEqual([]);
  expect(inbox.rows("messages")).toBe(0);
  checkRows("Inbox, 50 running turns", inbox.rows("turns"), 50);
  check("Inbox, 50 running turns, read", inbox.kib, 22);
});
