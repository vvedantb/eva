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
import { hasRepoAccess } from "./functions";
import { findSnapshotForRepo } from "./_repoSnapshots/config";
import { computerLeftoverValidator } from "./_validators/tableFields";
import { cancelTrackedWorkflow, isTrackedWorkflowRunning, workflow } from "./workflowManager";

const DAY_MS = 24 * 60 * 60_000;
const REBUILD_AFTER_MS = 7 * DAY_MS;
const RETRY_AFTER_MS = DAY_MS;
const DROP_UNUSED_AFTER_MS = 30 * DAY_MS;
const TRY_AGAIN_AFTER_MS = 15 * 60_000;
const MAX_TRIES = 5;
const MAX_ROWS = 1_000;

type Row = Doc<"computerSnapshots">;

function buildSoon(): Row["build"] {
  return { kind: "waiting", from: Date.now(), tries: 0 };
}

/** What `.eva/config.json` lists, or else the build commands of the app's cloud snapshot. */
async function commandsOf(db: GenericDatabaseReader<DataModel>, repo: Doc<"githubRepos">) {
  const { build, seed } = repo.computerCommands ?? {
    build: (await findSnapshotForRepo(db, repo._id))?.buildCommands ?? [],
    seed: [],
  };
  return {
    buildCommands: build,
    seedCommands: seed,
    fingerprint: computeSeedFingerprint({
      build,
      seed,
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
        build: buildSoon(),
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
    if (!current && mayBuild) await ctx.db.patch(row._id, { build: buildSoon() });
    return ready?.ref ?? null;
  },
});

/** The computer could not start this snapshot, so the next chats must not ask for it. */
export const markLost = internalMutation({
  args: { ...chatPlace, ref: v.string() },
  returns: v.null(),
  handler: async (ctx, { computerId, repoId, ref }) => {
    const row = await rowOf(ctx.db, computerId, repoId);
    if (row?.ready?.ref !== ref) return null;
    await ctx.db.patch(row._id, {
      ...withoutReady(row),
      build: row.build.kind === "running" ? row.build : buildSoon(),
    });
    return null;
  },
});

function withoutReady({ ready, leftovers }: Row): Pick<Row, "ready" | "leftovers"> {
  return {
    ready: undefined,
    leftovers: ready ? [...leftovers, { kind: "snapshot", ref: ready.ref }] : leftovers,
  };
}

async function isQuiet(ctx: MutationCtx, computerId: Id<"computers">): Promise<boolean> {
  const chats = await chatsAwakeOn(ctx, computerId);
  const working = await Promise.all(
    chats.map(async ({ _id, status }) => status === "starting" || (await hasOpenChatTurn(ctx.db, _id))),
  );
  return !working.includes(true);
}

/** Looks at each computer that is online and has snapshots, once a minute. */
export const advance = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const rows = await ctx.db.query("computerSnapshots").take(MAX_ROWS);
    for (const computerId of new Set(rows.map((row) => row.computerId))) {
      const computer = await ctx.db.get(computerId);
      const online = Date.now() - (computer?.lastSeenAt ?? 0) <= COMPUTER_OFFLINE_MS;
      if (!online || computer?.setup?.kind !== "ready") continue;
      await ctx.scheduler.runAfter(0, internal.computerSnapshots.advanceComputer, { computerId });
    }
    return null;
  },
});

/**
 * Brings the snapshots of one computer a step on: it starts a build that waits,
 * one at a time, ends a build whose workflow died, and deletes what nobody uses.
 */
export const advanceComputer = internalMutation({
  args: { computerId: v.id("computers") },
  returns: v.null(),
  handler: async (ctx, { computerId }) => {
    const computer = await ctx.db.get(computerId);
    if (!computer) return null;
    const rows = await ctx.db
      .query("computerSnapshots")
      .withIndex("by_computer_and_repo", (q) => q.eq("computerId", computerId))
      .take(MAX_ROWS);
    const next: Row[] = [];
    let building = false;
    for (const row of rows) {
      const allowed = await hasRepoAccess(ctx.db, row.repoId, computer.userId);
      const step = allowed ? await settle(ctx, row) : await release(ctx, row);
      if (step === "building") building = true;
      if (step === "ready to build") next.push(row);
    }
    const [first] = next;
    if (building || !first || !(await isQuiet(ctx, computerId))) return null;
    await startBuild(ctx, first);
    return null;
  },
});

type Step = "building" | "ready to build" | "done";

async function settle(ctx: MutationCtx, row: Row): Promise<Step> {
  const { build, ready, leftovers } = row;
  if (build.kind === "running") {
    if (await isTrackedWorkflowRunning(ctx, build.workflowId)) return "building";
    await endBuild(ctx, row, { error: "the preparation stopped", computerWentAway: true });
    return "done";
  }
  if (leftovers.length > 0) {
    await ctx.scheduler.runAfter(0, internal.computerSnapshotsNode.removeLeftovers, {
      id: row._id,
      leftovers,
    });
    return "done";
  }
  if (build.kind === "waiting") return build.from <= Date.now() ? "ready to build" : "done";
  if (build.kind === "failed") return "done";
  if (!ready) await ctx.db.delete(row._id);
  else if (Date.now() - ready.builtAt > DROP_UNUSED_AFTER_MS) {
    await ctx.db.patch(row._id, withoutReady(row));
  }
  return "done";
}

/** The owner of the computer can no longer open the app, or the app is gone. */
async function release(ctx: MutationCtx, row: Row): Promise<Step> {
  if (row.build.kind === "running") await cancelTrackedWorkflow(ctx, row.build.workflowId);
  if (row.ready || row.build.kind !== "idle") {
    await ctx.db.patch(row._id, { ...withoutReady(row), build: { kind: "idle" } });
    return "done";
  }
  return await settle(ctx, row);
}

async function startBuild(ctx: MutationCtx, { _id: id, build }: Row): Promise<void> {
  const workflowId = await workflow.start(
    ctx,
    internal.computerSnapshotWorkflow.computerSnapshotWorkflow,
    { id },
  );
  const tries = build.kind === "waiting" ? build.tries : 0;
  await ctx.db.patch(id, { build: { kind: "running", workflowId, tries } });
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
    if (!row) return null;
    const { computerId, repoId } = row;
    const [repo, computer] = await Promise.all([ctx.db.get(repoId), ctx.db.get(computerId)]);
    if (!repo || !computer || !(await hasRepoAccess(ctx.db, repoId, computer.userId))) return null;
    const { owner, name, installationId, defaultBaseBranch } = repo;
    return {
      computerId,
      repoId,
      owner,
      name,
      installationId,
      branch: defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
      ...(await commandsOf(ctx.db, repo)),
    };
  },
});

/** False when the build already ended. The computer then deletes the new thing. */
export const recordLeftover = internalMutation({
  args: { id: v.id("computerSnapshots"), leftover: computerLeftoverValidator },
  returns: v.boolean(),
  handler: async (ctx, { id, leftover }) => {
    const row = await ctx.db.get(id);
    if (!row) return false;
    await ctx.db.patch(id, { leftovers: [...row.leftovers, leftover] });
    return row.build.kind === "running";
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
    if (row?.build.kind !== "running") return null;
    await ctx.db.patch(id, {
      ready: { ...built, builtAt: Date.now() },
      build: { kind: "idle" },
      leftovers: withoutReady(row).leftovers.filter(({ ref }) => ref !== built.ref),
    });
    return null;
  },
});

const buildEnd = { error: v.string(), computerWentAway: v.boolean() };

export const fail = internalMutation({
  args: { id: v.id("computerSnapshots"), ...buildEnd },
  returns: v.null(),
  handler: async (ctx, { id, ...end }) => {
    const row = await ctx.db.get(id);
    if (row) await endBuild(ctx, row, end);
    return null;
  },
});

/** A build that lost its computer, by sleep or a restart, tries again some times. */
async function endBuild(
  ctx: MutationCtx,
  { _id, build }: Row,
  { error, computerWentAway }: { error: string; computerWentAway: boolean },
): Promise<void> {
  if (build.kind !== "running") return;
  const tries = build.tries + 1;
  const now = Date.now();
  await ctx.db.patch(_id, {
    build:
      computerWentAway && tries < MAX_TRIES
        ? { kind: "waiting", from: now + TRY_AGAIN_AFTER_MS, tries }
        : { kind: "failed", at: now, error },
  });
}
