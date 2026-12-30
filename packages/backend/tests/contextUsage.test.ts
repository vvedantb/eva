import { convexTest } from "convex-test";
import { describe, expect, test } from "bun:test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { deleteLog, insertLog } from "../convex/_logs/resultEvents";
import { retagTaskLogs } from "../convex/_logs/resolveProjectId";
import { projectMeter } from "../convex/_logs/projectMeter";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|context-usage";
const CHAT = "chat-1";

const tokens = (input: number, output: number, read: number, created: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: created,
});

function resultEvent(
  costUsd: number,
  model: string,
  usage: ReturnType<typeof tokens> & { iterations?: ReturnType<typeof tokens>[] },
  contextWindow?: number,
) {
  return JSON.stringify({
    total_cost_usd: costUsd,
    provider: "claude",
    duration_ms: 1000,
    usage,
    modelUsage: { [model]: { costUSD: costUsd, contextWindow } },
  });
}

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    await ctx.db.insert("users", { clerkId: "clerk|outsider" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "context-usage-test",
      installationId: 1,
      connectedBy: userId,
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Usage",
      rawInput: "usage",
      numId: 1,
      updatedAt: Date.now(),
    });
    return { repoId, projectId, userId };
  });
  const run = (rawResultEvent: string | undefined, entityId = CHAT, inProject = false) =>
    t.run((ctx) =>
      insertLog(ctx.db, {
        entityType: "session",
        entityId,
        entityTitle: "Chat",
        repoId: ids.repoId,
        projectId: inProject ? ids.projectId : undefined,
        rawResultEvent,
      }),
    );
  const usage = (scope: { kind: "chat"; entityId: string } | { kind: "project"; projectId: typeof ids.projectId }, clerkId = CLERK_ID) =>
    t.withIdentity({ subject: clerkId }).query(api.logs.contextUsage, { repoId: ids.repoId, scope });
  return { t, ...ids, run, usage, chat: { kind: "chat" as const, entityId: CHAT } };
}

describe("logs.contextUsage", () => {
  test("the saved meter matches history after missing models, a move, a rebuild and a deletion", async () => {
    const { t, userId, repoId, projectId, usage, run } = await fixture();
    const scope = { kind: "project" as const, projectId };
    const stored = () => t.run(({ db }) => projectMeter(db, projectId));
    const rebuild = () => t.mutation(internal.migrations.rebuildProjectMeter, { projectId });
    const sessionId = await t.run(({ db }) => db.insert("sessions", {
      repoId, userId, title: "Moved", status: "closed", workStatus: "done",
    }));
    const id = await run(resultEvent(1, "claude-opus-5", tokens(1, 1, 1, 1)), CHAT, true);
    await run(undefined, CHAT, true);
    expect((await stored())?.reading.usedTokens).toBe(4);
    expect(await usage(scope, "clerk|outsider")).toBeNull();
    await run(resultEvent(2, "claude-opus-5", tokens(2, 2, 2, 2)), sessionId);
    const move = (to: typeof projectId | undefined) =>
      t.run(ctx => retagTaskLogs(ctx, { _id: sessionId, repoId }, to));
    await move(projectId);
    const live = await usage(scope);
    expect(live?.usedTokens).toBe(8);
    expect(live?.costs.totalUSD).toBe(3);
    await rebuild();
    await rebuild();
    expect((await stored())?.totalUSD).toBe(3);
    expect(await usage(scope)).toEqual(live);
    await move(undefined);
    await rebuild();
    expect((await usage(scope))?.costs.totalUSD).toBe(1);
    await t.run(async ctx => {
      const log = await ctx.db.get(id);
      if (!log) throw new Error("Missing log");
      await deleteLog(ctx, log);
    });
    await rebuild();
    expect((await usage(scope))?.costs.totalUSD).toBe(0);
    expect((await usage(scope))?.usedTokens).toBe(0);
  }, TIMEOUT_MS);

  test(
    "shows the latest run's window, not summed cache reads, and the cost of every run",
    async () => {
      const f = await fixture();
      await f.run(resultEvent(17.47, "claude-opus-5", tokens(174, 26_911, 18_332_074, 90_464), 1_000_000));
      await f.run(
        resultEvent(
          18.19,
          "claude-opus-5",
          { ...tokens(10, 762, 1_316_586, 4650), iterations: [tokens(2, 78, 264_662, 480)] },
          1_000_000,
        ),
      );
      const usage = await f.usage(f.chat);
      expect(usage?.usedTokens).toBe(2 + 78 + 264_662 + 480);
      expect(usage?.maxTokens).toBe(1_000_000);
      expect(usage?.usage).toEqual({
        inputTokens: 10,
        outputTokens: 762,
        cachedInputReadTokens: 1_316_586,
        cachedInputWriteTokens: 4650,
      });
      expect(usage?.costs.totalUSD).toBeCloseTo(35.66);
    },
    TIMEOUT_MS,
  );

  test(
    "skips a latest run that reported no model",
    async () => {
      const f = await fixture();
      await f.run(resultEvent(1.5, "claude-opus-4-6", tokens(100, 200, 5000, 300)));
      await f.run(undefined);
      await f.run("{");
      const usage = await f.usage(f.chat);
      expect(usage?.model).toBe("claude-opus-4-6");
      expect(usage?.usedTokens).toBe(5600);
      expect(usage?.costs.totalUSD).toBeCloseTo(1.5);
    },
    TIMEOUT_MS,
  );

  test(
    "takes the window from the catalogue, or none for an unknown model",
    async () => {
      const f = await fixture();
      await f.run(resultEvent(1, "claude-opus-4-6", tokens(1, 2, 3, 4)));
      expect((await f.usage(f.chat))?.maxTokens).toBe(200_000);
      await f.run(resultEvent(1, "some-unreleased-model-9", tokens(1, 2, 3, 4)));
      expect((await f.usage(f.chat))?.maxTokens).toBeNull();
    },
    TIMEOUT_MS,
  );

  test(
    "adds up a project across its chats and leaves other chats out",
    async () => {
      const f = await fixture();
      await f.run(resultEvent(1, "claude-opus-5", tokens(1, 1, 1, 1)), "chat-a", true);
      await f.run(resultEvent(2, "claude-opus-5", tokens(2, 2, 2, 2)), "chat-b", true);
      await f.run(resultEvent(4, "claude-opus-5", tokens(4, 4, 4, 4)));
      const usage = await f.usage({ kind: "project", projectId: f.projectId });
      expect(usage?.costs.totalUSD).toBeCloseTo(3);
      expect(usage?.usedTokens).toBe(8);
    },
    TIMEOUT_MS,
  );

  test(
    "is empty with no runs, and for a user without access",
    async () => {
      const f = await fixture();
      expect(await f.usage(f.chat)).toBeNull();
      await f.run(resultEvent(1, "claude-opus-5", tokens(1, 1, 1, 1)));
      expect(await f.usage(f.chat, "clerk|outsider")).toBeNull();
    },
    TIMEOUT_MS,
  );
});
