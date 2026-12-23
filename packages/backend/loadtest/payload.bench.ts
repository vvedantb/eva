import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import { insertLog } from "../convex/_logs/resultEvents";
import schema from "../convex/schema";
import { modules } from "../tests/_helpers/convexModules";

const kib = (value: unknown) =>
  Buffer.byteLength(JSON.stringify(value) ?? "") / 1024;

function check(name: string, size: number, limit: number) {
  console.log(`Payload benchmark ${name}: ${size.toFixed(2)} KiB, limit ${limit} KiB`);
  expect(size, name).toBeLessThan(limit);
}

async function fixture() {
  const t = convexTest(schema, modules);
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
    return { userId, repoId, chatId };
  });
  return { t, user: t.withIdentity({ subject }), ...ids };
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
