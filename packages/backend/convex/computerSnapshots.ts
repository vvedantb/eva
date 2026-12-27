import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import { COMPUTER_OFFLINE_MS } from "@eva/shared/computerProtocol";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { chatsAwakeOn } from "./computers";
import { hasOpenChatTurn } from "./_chat/turnProjection";
import { computeSeedFingerprint } from "./_evaConfig/config";
import { findSnapshotForRepo } from "./_repoSnapshots/config";
import { isTrackedWorkflowRunning, workflow } from "./workflowManager";

const DAY_MS = 24 * 60 * 60_000;
const REBUILD_AFTER_MS = 7 * DAY_MS;
const RETRY_AFTER_MS = DAY_MS;
const DROP_UNUSED_AFTER_MS = 30 * DAY_MS;
const MAX_ROWS = 1_000;

type Row = Doc<"computerSnapshots">;

async function commandsOf(db: GenericDatabaseReader<DataModel>, repo: Doc<"githubRepos">) {
  const config = await findSnapshotForRepo(db, repo._id);
  const buildCommands = config?.buildCommands ?? [];
  const seedCommands = config?.computerSeedCommands ?? [];
  return {
    buildCommands,
    seedCommands,
    fingerprint: computeSeedFingerprint({
      build: buildCommands,
      seed: seedCommands,
      background: repo.backgroundCommands ?? [],
      stop: repo.stopCommands ?? [],
    }),
  };
}

async function rowOf(
  db: GenericDatabaseReader<DataModel>,
  computerId: Id<"computers">,
  repoId: Id<"githubRepos">,
): Promise<Row | null> {
  return await db
    .query("computerSnapshots")
    .withIndex("by_computer_and_repo", (q) =>
      q.eq("computerId", computerId).eq("repoId", repoId),
    )
    .unique();
}

const chatPlace = { computerId: v.id("computers"), repoId: v.id("githubRepos") };

/**
 * The snapshot from which a new chat on the computer starts. Null means that the
 * chat clones. It also asks for a build when there is no snapshot, or when the
 * snapshot is old or its commands changed. Chats use the old one until then.
 */
export const forNewChat = internalMutation({
  args: chatPlace,
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { computerId, repoId }) => {
    const [repo, row] = await Promise.all([
      ctx.db.get(repoId),
      rowOf(ctx.db, computerId, repoId),
    ]);
    if (!repo) return null;
    if (!row) {
      await ctx.db.insert("computerSnapshots", {
        computerId,
        repoId,
        build: { kind: "waiting" },
        leftovers: [],
      });
      return null;
    }
    const { ready, build } = row;
    const now = Date.now();
    const current =
      ready !== undefined &&
      now - ready.builtAt < REBUILD_AFTER_MS &&
      ready.fingerprint === (await commandsOf(ctx.db, repo)).fingerprint;
    const mayBuild =
      build.kind === "idle" || (build.kind === "failed" && now - build.at > RETRY_AFTER_MS);
    if (!current && mayBuild) await ctx.db.patch(row._id, { build: { kind: "waiting" } });
    return ready?.ref ?? null;
  },
});

/** The computer no longer has this snapshot, so the next chats must not ask for it. */
export const markLost = internalMutation({
  args: { ...chatPlace, ref: v.string() },
  returns: v.null(),
  handler: async (ctx, { computerId, repoId, ref }) => {
    const row = await rowOf(ctx.db, computerId, repoId);
    if (row?.ready?.ref !== ref) return null;
    await ctx.db.patch(row._id, {
      ready: undefined,
      build: row.build.kind === "running" ? row.build : { kind: "waiting" },
    });
    return null;
  },
});

async function isUsable(ctx: MutationCtx, computerId: Id<"computers">): Promise<boolean> {
  const computer = await ctx.db.get(computerId);
  return (
    computer?.setup?.kind === "ready" &&
    Date.now() - (computer.lastSeenAt ?? 0) <= COMPUTER_OFFLINE_MS
  );
}

async function isQuiet(ctx: MutationCtx, computerId: Id<"computers">): Promise<boolean> {
  const chats = await chatsAwakeOn(ctx, computerId);
  const working = await Promise.all(
    chats.map(async ({ _id, status }) => status === "starting" || (await hasOpenChatTurn(ctx.db, _id))),
  );
  return !working.includes(true);
}

/**
 * Brings every snapshot one step on: it starts the builds that wait, one for
 * each computer, ends a build whose workflow died, and deletes what nobody uses.
 */
export const advance = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const rows = await ctx.db.query("computerSnapshots").take(MAX_ROWS);
    for (const computerId of new Set(rows.map((row) => row.computerId))) {
      if (!(await isUsable(ctx, computerId))) continue;
      await advanceComputer(ctx, computerId, rows.filter((row) => row.computerId === computerId));
    }
    return null;
  },
});

async function advanceComputer(
  ctx: MutationCtx,
  computerId: Id<"computers">,
  rows: Row[],
): Promise<void> {
  const running = rows.find(({ build }) => build.kind === "running");
  if (running?.build.kind === "running") {
    if (await isTrackedWorkflowRunning(ctx, running.build.workflowId)) return;
    await ctx.db.patch(running._id, {
      build: { kind: "failed", at: Date.now(), error: "the preparation stopped" },
    });
    return;
  }
  for (const row of rows) await cleanUp(ctx, row);
  const next = rows.find(({ build }) => build.kind === "waiting");
  if (!next || !(await isQuiet(ctx, computerId))) return;
  const workflowId = await workflow.start(
    ctx,
    internal.computerSnapshotWorkflow.computerSnapshotWorkflow,
    { id: next._id },
  );
  await ctx.db.patch(next._id, { build: { kind: "running", workflowId } });
}

async function cleanUp(ctx: MutationCtx, row: Row): Promise<void> {
  if (row.leftovers.length > 0) {
    await ctx.scheduler.runAfter(0, internal.computerSnapshotsNode.removeLeftovers, {
      id: row._id,
      leftovers: row.leftovers,
    });
    return;
  }
  if (row.build.kind !== "idle") return;
  if (!row.ready) await ctx.db.delete(row._id);
  else if (Date.now() - row.ready.builtAt > DROP_UNUSED_AFTER_MS) {
    await ctx.db.patch(row._id, {
      ready: undefined,
      leftovers: [{ kind: "snapshot", ref: row.ready.ref }],
    });
  }
}

export const removedLeftover = internalMutation({
  args: { id: v.id("computerSnapshots"), ref: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, ref }) => {
    const row = await ctx.db.get(id);
    if (row) {
      await ctx.db.patch(id, { leftovers: row.leftovers.filter((entry) => entry.ref !== ref) });
    }
    return null;
  },
});

export const buildTarget = internalQuery({
  args: { id: v.id("computerSnapshots") },
  returns: v.union(
    v.object({
      ...chatPlace,
      owner: v.string(),
      name: v.string(),
      installationId: v.number(),
      branch: v.string(),
      buildCommands: v.array(v.string()),
      seedCommands: v.array(v.string()),
      fingerprint: v.string(),
    }),
    v.null(),
  ),
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    const repo = row && (await ctx.db.get(row.repoId));
    if (!row || !repo) return null;
    const { owner, name, installationId, defaultBaseBranch } = repo;
    return {
      computerId: row.computerId,
      repoId: row.repoId,
      owner,
      name,
      installationId,
      branch: defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
      ...(await commandsOf(ctx.db, repo)),
    };
  },
});

/** False when the build already ended: the caller then deletes the container. */
export const claimContainer = internalMutation({
  args: { id: v.id("computerSnapshots"), ref: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { id, ref }) => {
    const row = await ctx.db.get(id);
    if (row?.build.kind !== "running") return false;
    await ctx.db.patch(id, { leftovers: [...row.leftovers, { kind: "container", ref }] });
    return true;
  },
});

export const publish = internalMutation({
  args: {
    id: v.id("computerSnapshots"),
    ref: v.string(),
    fingerprint: v.string(),
    warning: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { id, ...built }) => {
    const row = await ctx.db.get(id);
    if (!row) return null;
    await ctx.db.patch(id, {
      ready: { ...built, builtAt: Date.now() },
      build: { kind: "idle" },
      leftovers: row.ready
        ? [...row.leftovers, { kind: "snapshot", ref: row.ready.ref }]
        : row.leftovers,
    });
    return null;
  },
});

/** A computer that went away in the middle of a build tries again when it is back. */
export const fail = internalMutation({
  args: { id: v.id("computerSnapshots"), error: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, error }) => {
    const row = await ctx.db.get(id);
    if (!row) return null;
    const cameToAnEnd = await isUsable(ctx, row.computerId);
    await ctx.db.patch(id, {
      build: cameToAnEnd ? { kind: "failed", at: Date.now(), error } : { kind: "waiting" },
    });
    return null;
  },
});
