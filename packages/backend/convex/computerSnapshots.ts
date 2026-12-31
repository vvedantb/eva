import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import { isComputerOffline } from "@eva/shared/computerProtocol";
import { FALLBACK_GIT_BASE_BRANCH, sandboxStartupEntityId } from "@eva/shared";
import { internalAction, internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { chatsAwakeOn, computerWithReport } from "./_computers/access";
import { awaitsUpdate } from "./_computers/connector";
import { hasOpenChatTurn } from "./_chat/turnProjection";
import { computeSeedFingerprint } from "./_evaConfig/config";
import { hasRepoAccess, userCanAccessRepo } from "./functions";
import { inboxScopeFor } from "./_inboxScope";
import { repoDisplayLabel } from "./_githubRepos/helpers";
import { forgetPreparedContents, recordPreparedContents } from "./_repoSnapshots/comparison";
import { findSnapshotForRepo } from "./_repoSnapshots/config";
import { preparedContentsValidator } from "./_repoSnapshots/contents";
import { seedSandboxStartupActivity } from "./_sandbox/startupActivity";
import { isSupersededStart } from "./_sandbox/transitions";
import { sessionOwner, sessionSandboxProfile } from "./_sessions/owner";
import { computerLeftoverValidator } from "./_validators/tableFields";
import { cancelTrackedWorkflow, isTrackedWorkflowRunning, workflow } from "./workflowManager";

const DAY_MS = 24 * 60 * 60_000;
const REBUILD_AFTER_MS = 7 * DAY_MS;
const RETRY_AFTER_MS = DAY_MS;
const DROP_UNUSED_AFTER_MS = 30 * DAY_MS;
const TRY_AGAIN_AFTER_MS = 15 * 60_000;
const MAX_TRIES = 3;
const MAX_ROWS = 1_000;
const COPY_FORMAT = "with-failure-reasons";

type Row = Doc<"computerSnapshots">;

function buildSoon(): Row["build"] {
  return { kind: "waiting", from: Date.now(), tries: 0 };
}

async function commandsOf(db: GenericDatabaseReader<DataModel>, repo: Doc<"githubRepos">) {
  const { buildCommands = [], seedCommands = [] } =
    (await findSnapshotForRepo(db, repo._id)) ?? {};
  return {
    buildCommands,
    seedCommands,
    fingerprint: `${COPY_FORMAT}:${computeSeedFingerprint({
      build: buildCommands,
      seed: seedCommands,
      background: repo.backgroundCommands ?? [],
      stop: repo.stopCommands ?? [],
    })}`,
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
 * snapshot is old or its commands changed. One that lacks something, for example
 * the data, is old after a day. Chats use the old one until then. A snapshot that an
 * earlier Eva prepared in another way does not wait for a chat: see `settle`.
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
      await askForFirst(ctx, { computerId, repoId });
      return null;
    }
    const { ready, build } = row;
    const now = Date.now();
    const { fingerprint } = await commandsOf(ctx.db, repo);
    const current =
      ready !== undefined &&
      now - ready.builtAt < (ready.warning ? RETRY_AFTER_MS : REBUILD_AFTER_MS) &&
      ready.fingerprint === fingerprint;
    const mayBuild =
      build.kind === "idle" ||
      (build.kind === "failed" &&
        (now - build.at > RETRY_AFTER_MS || build.fingerprint !== fingerprint));
    if (!current && mayBuild) await ctx.db.patch(row._id, { build: buildSoon() });
    return ready?.ref ?? null;
  },
});

async function askForFirst(
  ctx: MutationCtx,
  place: { computerId: Id<"computers">; repoId: Id<"githubRepos"> },
): Promise<Id<"computerSnapshots">> {
  return await ctx.db.insert("computerSnapshots", {
    ...place,
    build: buildSoon(),
    leftovers: [],
  });
}

async function awaitedSnapshot(ctx: QueryCtx, session: Doc<"sessions">) {
  const { computerId, repoId, sandboxId, forkSourceSandboxId } = session;
  if (session.status !== "starting" || !computerId || sandboxId || forkSourceSandboxId) return null;
  if (!sessionSandboxProfile(sessionOwner(session)).holdsRepo) return null;
  const [repo, computer, row] = await Promise.all([
    ctx.db.get(repoId),
    computerWithReport(ctx.db, computerId),
    rowOf(ctx.db, computerId, repoId),
  ]);
  if (!repo || !computer || row?.ready) return null;
  if (row?.build.kind === "failed") return null;
  if (!(await userCanAccessRepo(ctx.db, repo, computer.userId))) return null;
  if ((await commandsOf(ctx.db, repo)).seedCommands.length === 0) return null;
  return { repo, computer, row };
}

/** True while the chat waits for a first snapshot that the computer builds now. */
export async function waitsForBuild(ctx: QueryCtx, session: Doc<"sessions">): Promise<boolean> {
  const awaited = await awaitedSnapshot(ctx, session);
  return awaited !== null && (await isBuilding(ctx, awaited.computer._id));
}

/**
 * True while a chat must wait for the first snapshot: only a snapshot holds what the
 * app's seed commands bring, its data and its settings. The build starts at once, also
 * when agents work on the computer, because a person waits for it. After a failed
 * build, and for an app without seed commands, the chat clones.
 */
export const holdFirstChat = internalMutation({
  args: { sessionId: v.id("sessions"), startAttempt: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { sessionId, startAttempt }) => {
    const session = await ctx.db.get(sessionId);
    if (!session || isSupersededStart(session.sandboxStartAttempt, startAttempt)) return false;
    const awaited = await awaitedSnapshot(ctx, session);
    if (!awaited) return false;
    const { repo, computer, row } = awaited;
    const place = { computerId: computer._id, repoId: repo._id };
    if (!isComputerOffline(computer, Date.now()) && !awaitsUpdate(computer) && !(await isBuilding(ctx, computer._id))) {
      const next = row ?? (await ctx.db.get(await askForFirst(ctx, place)));
      if (next) await startBuild(ctx, next);
    }
    await seedSandboxStartupActivity(
      ctx,
      sandboxStartupEntityId({ kind: "session", sessionId }),
      `Preparing ${repoDisplayLabel(repo)} on ${computer.name}. Later chats start without this wait`,
    );
    return true;
  },
});

async function isBuilding(ctx: QueryCtx, computerId: Id<"computers">): Promise<boolean> {
  const rows = await ctx.db
    .query("computerSnapshots")
    .withIndex("by_computer_and_repo", (q) => q.eq("computerId", computerId))
    .take(MAX_ROWS);
  return rows.some(({ build }) => build.kind === "running");
}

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

function maintenanceAt({ build, ready, leftovers }: Row): number {
  if (leftovers.length > 0 || build.kind === "running") return 0;
  if (build.kind === "waiting") return build.from;
  if (build.kind === "failed") return Infinity;
  if (!ready || !ready.fingerprint.startsWith(`${COPY_FORMAT}:`)) return 0;
  return ready.builtAt + DROP_UNUSED_AFTER_MS + 1;
}

/** Keep clock reads and heartbeat reports out of the cached schedule. An invalidated scope forces a live access check. */
export const maintenanceSchedule = internalQuery({
  args: {},
  returns: v.array(v.object({ computerId: v.id("computers"), at: v.number() })),
  handler: async (ctx) => {
    const rows = await ctx.db.query("computerSnapshots").take(MAX_ROWS);
    const byComputer = new Map<Id<"computers">, Row[]>();
    for (const row of rows) {
      const group = byComputer.get(row.computerId) ?? [];
      group.push(row);
      byComputer.set(row.computerId, group);
    }
    const sweepMayBeIncomplete = rows.length === MAX_ROWS;
    const scopes = new Map<Id<"users">, ReturnType<typeof inboxScopeFor>>();
    const plan = await Promise.all([...byComputer].map(async ([computerId, snapshots]) => {
      const computer = await ctx.db.get(computerId);
      if (computer?.setup?.kind !== "ready") return null;
      const at = sweepMayBeIncomplete ? 0 : Math.min(...snapshots.map(maintenanceAt));
      if (at === 0) return { computerId, at };
      const access = scopes.get(computer.userId) ?? inboxScopeFor(ctx.db, computer.userId);
      scopes.set(computer.userId, access);
      const scope = await access;
      if (!scope || !snapshots.every(row => scope.repoIds.includes(row.repoId))) return { computerId, at: 0 };
      return Number.isFinite(at) ? { computerId, at } : null;
    }));
    return plan.filter(row => row !== null);
  },
});

export const advance = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    const plan = await ctx.runQuery(internal.computerSnapshots.maintenanceSchedule, {});
    const now = Date.now();
    await Promise.all(plan.filter(row => row.at <= now).map(({ computerId }) =>
      ctx.scheduler.runAfter(0, internal.computerSnapshots.advanceComputer, { computerId }),
    ));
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
    const computer = await computerWithReport(ctx.db, computerId);
    if (computer?.setup?.kind !== "ready" || isComputerOffline(computer, Date.now())) return null;
    const rows = await ctx.db.query("computerSnapshots")
      .withIndex("by_computer_and_repo", (q) => q.eq("computerId", computerId))
      .take(MAX_ROWS);
    const next: Row[] = [];
    let building = false;
    for (const row of rows) {
      const allowed = await hasRepoAccess(ctx.db, row.repoId, computer.userId);
      const step = allowed ? await settle(ctx, row) : await releaseWithoutAccess(ctx, row);
      if (step === "building") building = true;
      if (step === "ready to build") next.push(row);
    }
    const [first] = next;
    if (building || !first || awaitsUpdate(computer) || !(await isQuiet(ctx, computerId))) return null;
    await startBuild(ctx, first);
    return null;
  },
});

type Step = "building" | "ready to build" | "done";

async function settle(ctx: MutationCtx, row: Row): Promise<Step> {
  const { build, ready, leftovers } = row;
  if (maintenanceAt(row) > Date.now()) return "done";
  if (build.kind === "running") {
    if (await isTrackedWorkflowRunning(ctx, build.workflowId)) return "building";
    await endBuild(ctx, row, { error: "the preparation stopped", tryAgain: true });
    return "done";
  }
  if (leftovers.length > 0) {
    await ctx.scheduler.runAfter(0, internal.computerSnapshotsNode.removeLeftovers, {
      id: row._id,
      leftovers,
    });
    return "done";
  }
  if (build.kind === "waiting") return "ready to build";
  if (!ready) {
    await ctx.db.delete(row._id);
    await forgetPreparedContents(ctx, row.repoId, row.computerId);
  } else if (Date.now() - ready.builtAt > DROP_UNUSED_AFTER_MS) {
    await ctx.db.patch(row._id, withoutReady(row));
  } else {
    await ctx.db.patch(row._id, { build: buildSoon() });
  }
  return "done";
}

async function releaseWithoutAccess(ctx: MutationCtx, row: Row): Promise<Step> {
  if (row.build.kind === "running") await cancelTrackedWorkflow(ctx, row.build.workflowId);
  if (row.ready || row.build.kind !== "idle") {
    await ctx.db.patch(row._id, { ...withoutReady(row), build: { kind: "idle" } });
    return "done";
  }
  return await settle(ctx, row);
}

async function startBuild(ctx: MutationCtx, { _id: id, build, repoId }: Row): Promise<void> {
  const repo = await ctx.db.get(repoId);
  const fingerprint = repo ? (await commandsOf(ctx.db, repo)).fingerprint : undefined;
  const workflowId = await workflow.start(
    ctx,
    internal.computerSnapshotWorkflow.computerSnapshotWorkflow,
    { id },
  );
  const tries = build.kind === "waiting" ? build.tries : 0;
  await ctx.db.patch(id, { build: { kind: "running", workflowId, tries, fingerprint } });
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
    if (!repo || !computer || !(await userCanAccessRepo(ctx.db, repo, computer.userId))) return null;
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
    contents: v.optional(v.union(preparedContentsValidator, v.null())),
  },
  returns: v.null(),
  handler: async (ctx, { id, contents = null, ...built }) => {
    const row = await ctx.db.get(id);
    if (row?.build.kind !== "running") return null;
    await ctx.db.patch(id, {
      ready: { ...built, builtAt: Date.now() },
      build: { kind: "idle" },
      leftovers: withoutReady(row).leftovers.filter(({ ref }) => ref !== built.ref),
    });
    await recordPreparedContents(ctx, {
      repoId: row.repoId,
      computerId: row.computerId,
      commands: built.fingerprint.slice(COPY_FORMAT.length + 1),
      contents,
    });
    return null;
  },
});

const buildEnd = { error: v.string(), tryAgain: v.boolean() };

/** For example, the computer slept or restarted: such a build may `tryAgain`. */
export const fail = internalMutation({
  args: { id: v.id("computerSnapshots"), ...buildEnd },
  returns: v.null(),
  handler: async (ctx, { id, ...end }) => {
    const row = await ctx.db.get(id);
    if (row) await endBuild(ctx, row, end);
    return null;
  },
});

async function endBuild(
  ctx: MutationCtx,
  { _id, build }: Row,
  { error, tryAgain }: { error: string; tryAgain: boolean },
): Promise<void> {
  if (build.kind !== "running") return;
  const tries = build.tries + 1;
  const now = Date.now();
  await ctx.db.patch(_id, {
    build:
      tryAgain && tries < MAX_TRIES
        ? { kind: "waiting", from: now + TRY_AGAIN_AFTER_MS, tries, error }
        : { kind: "failed", at: now, error, fingerprint: build.fingerprint },
  });
}
