import { asWorkSession } from "./_sessions/record";
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { authMutation, authQuery, isOnSomeoneElsesComputer, requireAppAdmin } from "./functions";
import {
  gatherAccessibleRepos,
  repoDisplayLabel,
} from "./_githubRepos/helpers";
import { filterActiveEntities } from "./numId";
import { resolveUserDisplayFirstName } from "./_userProviderAccounts/defaults";
import {
  entityHref,
  projectTaskPath,
  repoBasePath,
  sandboxPresenceRoomId,
} from "@eva/shared";
import { firstPresentUserInRoom } from "./presence";
import {
  openChatEntityIdsFor,
  sessionIsExecuting,
} from "./_chat/turnProjection";
import { findMainChat } from "./_sessionChats/helpers";
import { requestSessionSandboxStop } from "./_sessions/sandbox";
import {
  nextRunnableQueuedMessage,
  usageLimitHoldFor,
} from "./_queues/helpers";
import { sessionOwner } from "./_sessions/owner";
import { listSandboxOwnerRows } from "./_sandbox/owner";
import { findLatestTurn } from "./_chat/turnStore";
import { isTrackedWorkflowRunning } from "./workflowManager";
import {
  getSandboxActivity,
  sandboxActivityRefArgs,
  type SandboxActivityRef,
} from "./_sandbox/activity";
import {
  decideIdlePause,
  fallbackLastActivity,
  idleDeadline,
  isStreamingRowFresh,
  resolveIdleThresholds,
  type IdlePauseDecision,
  type IdleThresholds,
} from "./_sandbox/idlePolicy";
import {
  sandboxActivitySourceValidator,
  sandboxIdlePauseModeValidator,
} from "./_validators/tableFields";

const MAX_PAUSES_PER_RUN = 25;

export const IDLE_SWEEP_MINUTES = 5;
const SWEEP_OVERLAP_MS = 30_000;
const SCHEDULE_AHEAD_MS = IDLE_SWEEP_MINUTES * 60_000 + SWEEP_OVERLAP_MS;

const settingsShape = {
  mode: sandboxIdlePauseModeValidator,
  afterAgentMinutes: v.number(),
  afterInteractionMinutes: v.number(),
};

/** Settings-page read. Defaults (off / 5 / 20) when the row or fields are missing. */
export const getSandboxIdlePauseSettings = authQuery({
  args: {},
  returns: v.object(settingsShape),
  handler: async (ctx) => {
    const doc = await ctx.db.query("appSettings").first();
    const thresholds = resolveIdleThresholds(doc);
    return thresholdsToMinutes(thresholds);
  },
});

export const setSandboxIdlePauseSettings = authMutation({
  args: settingsShape,
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAppAdmin(ctx.db, ctx.userId);
    if (
      !Number.isFinite(args.afterAgentMinutes) ||
      !Number.isFinite(args.afterInteractionMinutes) ||
      args.afterAgentMinutes < 1 ||
      args.afterInteractionMinutes < 1
    ) {
      throw new Error("Idle pause minutes must be at least 1");
    }
    const patch = {
      sandboxIdlePauseMode: args.mode,
      sandboxIdleAfterAgentMinutes: Math.floor(args.afterAgentMinutes),
      sandboxIdleAfterInteractionMinutes: Math.floor(
        args.afterInteractionMinutes,
      ),
    };
    const existing = await ctx.db.query("appSettings").first();
    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert("appSettings", {
        sandboxAutoStopEnabled: false,
        sandboxAutoStopTime: "22:00",
        sandboxAutoStopTimeZone: "UTC",
        ...patch,
      });
    }
    return null;
  },
});

/**
 * Switches the idle and leak sweeps off. `scripts/sync-prod-to-dev.mjs` runs
 * it after each import: the mirrored row carries prod's `on`, and dev's sweeps
 * would then act on a stale copy of prod's sessions.
 */
export const switchOffInternal = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const existing = await ctx.db.query("appSettings").first();
    if (existing) {
      await ctx.db.patch(existing._id, { sandboxIdlePauseMode: "off" });
    }
    return null;
  },
});

const AWAKE_PER_REPO_LIMIT = 64;

const awakeSandboxValidator = v.object({
  kind: v.union(v.literal("session"), v.literal("task"), v.literal("project")),
  entityId: v.string(),
  title: v.string(),
  repoLabel: v.string(),
  computerName: v.optional(v.string()),
  repoId: v.id("githubRepos"),
  href: v.optional(v.string()),
  busy: v.boolean(),
  viewerName: v.optional(v.string()),
  lastUserActivityAt: v.number(),
  lastUserActivitySource: v.optional(sandboxActivitySourceValidator),
  lastUserName: v.optional(v.string()),
  lastAgentFinishedAt: v.optional(v.number()),
  idleDeadline: v.number(),
});

/**
 * Sandbox status page: every awake sandbox the caller can see, with who last
 * kept it awake and when idle pause will stop it. Indexed per accessible repo,
 * so it never scans the entity tables.
 */
export const listAwakeSandboxes = authQuery({
  args: {},
  returns: v.object({
    mode: sandboxIdlePauseModeValidator,
    sandboxes: v.array(awakeSandboxValidator),
  }),
  handler: async (ctx) => {
    const thresholds = resolveIdleThresholds(
      await ctx.db.query("appSettings").first(),
    );
    const repos = await gatherAccessibleRepos(ctx.db, ctx.userId, true);
    const perRepo = await Promise.all(
      repos.map(async (repo) => {
        const entities = (await awakeEntitiesInRepo(ctx, repo._id)).filter(
          ({ doc }) => !isOnSomeoneElsesComputer(doc, ctx.userId),
        );
        const rows = await Promise.all(
          entities.map(async (entity) => {
            const candidate = await inspectEntity(ctx, entity);
            if (!candidate) return null;
            const { computerId } = entity.doc;
            const [shown, computer] = await Promise.all([
              shownSandboxOwner(ctx, entity.doc, repo),
              computerId ? ctx.db.get(computerId) : null,
            ]);
            return {
              kind: shown.kind,
              entityId: String(entity.doc._id),
              title: shown.title,
              repoLabel: repoDisplayLabel(repo),
              computerName: computer?.name,
              repoId: repo._id,
              href: shown.href,
              busy: candidate.busy,
              viewerName: await displayName(ctx, candidate.presentUserId),
              lastUserActivityAt: candidate.lastUserActivityAt,
              lastUserActivitySource: candidate.lastUserActivitySource,
              lastUserName: await displayName(
                ctx,
                candidate.lastUserActivityUserId,
              ),
              lastAgentFinishedAt: candidate.lastAgentFinishedAt,
              idleDeadline: idleDeadline({ ...candidate, thresholds }),
            };
          }),
        );
        return rows.filter((row) => row !== null);
      }),
    );
    return {
      mode: thresholds.mode,
      sandboxes: perRepo
        .flat()
        .sort((a, b) => b.lastUserActivityAt - a.lastUserActivityAt),
    };
  },
});

type AwakeEntity = { kind: "session"; doc: Doc<"sessions"> };

async function awakeEntitiesInRepo(
  ctx: QueryCtx,
  repoId: Id<"githubRepos">,
): Promise<AwakeEntity[]> {
  const sessions = await ctx.db
    .query("sessions")
    .withIndex("by_repo_and_status", (q) =>
      q.eq("repoId", repoId).eq("status", "active"),
    )
    .take(AWAKE_PER_REPO_LIMIT);
  return filterActiveEntities(sessions)
    .filter((doc) => doc.sandboxId)
    .map((doc) => ({ kind: "session" as const, doc }));
}

async function shownSandboxOwner(
  ctx: QueryCtx,
  session: Doc<"sessions">,
  repo: Doc<"githubRepos">,
): Promise<{
  kind: "session" | "task" | "project";
  title: string;
  href: string | undefined;
}> {
  const owner = sessionOwner(session);
  if (owner.kind === "task") {
    const work = asWorkSession(session);
    if (work) {
      const project = work.projectId ? await ctx.db.get(work.projectId) : null;
      const href =
        project?.numId !== undefined && work.numId !== undefined
          ? projectTaskPath(repoBasePath(repo), project.numId, work.numId)
          : undefined;
      return { kind: "task", title: work.title, href };
    }
  } else if (owner.kind === "project" || owner.kind === "projectPreview") {
    const project = await ctx.db.get(owner.projectId);
    if (project) {
      const href =
        project.numId === undefined ? undefined : entityHref("project", repo, project.numId);
      return { kind: "project", title: project.title, href };
    }
  }
  const href =
    session.numId === undefined ? undefined : entityHref("session", repo, session.numId);
  return { kind: "session", title: session.title, href };
}

async function inspectEntity(
  ctx: QueryCtx,
  entity: AwakeEntity,
): Promise<Candidate | null> {
  return await inspectSession(ctx, entity.doc._id);
}

async function displayName(
  ctx: QueryCtx,
  userId: Id<"users"> | undefined,
): Promise<string | undefined> {
  return userId ? await resolveUserDisplayFirstName(ctx.db, userId) : undefined;
}

export const getSettingsInternal = internalQuery({
  args: {},
  returns: v.object({
    mode: sandboxIdlePauseModeValidator,
    afterAgentMs: v.number(),
    afterInteractionMs: v.number(),
  }),
  handler: async (ctx) => {
    const doc = await ctx.db.query("appSettings").first();
    return resolveIdleThresholds(doc);
  },
});

function thresholdsToMinutes(thresholds: IdleThresholds) {
  return {
    mode: thresholds.mode,
    afterAgentMinutes: Math.round(thresholds.afterAgentMs / 60_000),
    afterInteractionMinutes: Math.round(thresholds.afterInteractionMs / 60_000),
  };
}

const candidateValidator = v.object({
  status: v.optional(v.string()),
  busy: v.boolean(),
  present: v.boolean(),
  presentUserId: v.optional(v.id("users")),
  lastUserActivityAt: v.number(),
  lastUserActivitySource: v.optional(sandboxActivitySourceValidator),
  lastUserActivityUserId: v.optional(v.id("users")),
  lastAgentFinishedAt: v.optional(v.number()),
});

type Candidate = Infer<typeof candidateValidator>;

function decidePause(
  candidate: Candidate,
  thresholds: IdleThresholds,
): IdlePauseDecision {
  return decideIdlePause({
    now: Date.now(),
    mode: thresholds.mode,
    status: candidate.status,
    busy: candidate.busy,
    present: candidate.present,
    lastUserActivityAt: candidate.lastUserActivityAt,
    lastAgentFinishedAt: candidate.lastAgentFinishedAt,
    thresholds,
  });
}

async function hasPendingWork(ctx: QueryCtx, entityId: string): Promise<boolean> {
  const streaming = await ctx.db
    .query("streamingActivity")
    .withIndex("by_entity", (q) => q.eq("entityId", entityId))
    .first();
  if (streaming && isStreamingRowFresh(streaming, Date.now())) return true;
  const parentId = ctx.db.normalizeId("sessionChats", entityId);
  if (!parentId) return false;
  const chat = await ctx.db.get(parentId);
  const queued = await nextRunnableQueuedMessage(ctx, parentId, {
    stoppedAt: chat?.queueHeldAt,
    askedAt: undefined,
  });
  if (queued === null) return false;
  const hold = await usageLimitHoldFor(
    ctx,
    parentId,
    queued,
    queued.providerAccountId,
  );
  return hold === null;
}

async function inspectSession(
  ctx: QueryCtx,
  sessionId: Id<"sessions">,
): Promise<Candidate | null> {
  const session = await ctx.db.get(sessionId);
  if (!session) return null;
  const chat = await findMainChat(ctx.db, sessionId);
  const chatBusy =
    chat !== null &&
    (chat.pendingTurn !== undefined ||
      (await hasPendingWork(ctx, String(chat._id))));
  const busy =
    sessionIsExecuting(
      session,
      await openChatEntityIdsFor(ctx.db, sessionId),
    ) ||
    chatBusy ||
    (await hasPendingWork(ctx, String(sessionId)));
  return await finishCandidate(
    ctx,
    { kind: "session", entityId: String(sessionId) },
    session.status,
    busy,
    [session.updatedAt],
    session._creationTime,
  );
}

async function finishCandidate(
  ctx: QueryCtx,
  ref: SandboxActivityRef,
  status: string | undefined,
  busy: boolean,
  fallbacks: Array<number | undefined>,
  creationTime: number,
): Promise<Candidate> {
  const [activity, presentUser] = await Promise.all([
    getSandboxActivity(ctx.db, ref),
    firstPresentUserInRoom(ctx, sandboxPresenceRoomId(ref.entityId)),
  ]);
  return {
    status,
    busy,
    present: presentUser !== null,
    presentUserId:
      presentUser === null
        ? undefined
        : (ctx.db.normalizeId("users", presentUser) ?? undefined),
    lastUserActivityAt:
      activity?.lastUserActivityAt ??
      fallbackLastActivity(fallbacks, creationTime),
    lastUserActivitySource: activity?.lastUserActivitySource,
    lastUserActivityUserId: activity?.lastUserActivityUserId,
    lastAgentFinishedAt: activity?.lastAgentFinishedAt,
  };
}

export const inspectCandidate = internalQuery({
  args: sandboxActivityRefArgs,
  returns: v.union(candidateValidator, v.null()),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("sessions", args.entityId);
    return id ? await inspectSession(ctx, id) : null;
  },
});

/**
 * What Eva wants for one Vercel sandbox, judged from every row that points at
 * it (`listSandboxOwnerRows`):
 *   - `unknown`  — no row owns it (another deployment, seed prep, a one-shot
 *                  agent that stores no sandbox id): never touch it.
 *   - `wanted`   — a session is active/starting, busy, or has a tab open; or a
 *                  automation run still needs it (`automationRunWantsSandbox`).
 *   - `stopping` — a session is mid-stop and nothing wants the VM.
 *   - `closed`   — nothing wants it, so a running VM is a leak.
 *
 * The Vercel SDK resumes a stopped sandbox on any exec (lazy resume), so a
 * background job that runs a command after Stop silently wakes the VM while
 * the owner row still says `closed`. Idle pause only scans `active` sessions,
 * so the leak sweep is what stops those VMs and every idle automation VM.
 */
export type SandboxOwnerState = "unknown" | "wanted" | "stopping" | "closed";

export const sandboxOwnerStateValidator = v.union(
  v.literal("unknown"),
  v.literal("wanted"),
  v.literal("stopping"),
  v.literal("closed"),
);

export async function resolveSandboxOwnerState(
  ctx: QueryCtx,
  sandboxId: string,
): Promise<
  | { state: "unknown" }
  | { state: Exclude<SandboxOwnerState, "unknown">; repoId: Id<"githubRepos"> }
> {
  const { sessions, automationRuns } = await listSandboxOwnerRows(
    ctx.db,
    sandboxId,
  );
  const repoId = sessions[0]?.repoId ?? automationRuns[0]?.repoId;
  if (!repoId) return { state: "unknown" };
  let stopping = false;
  for (const session of sessions) {
    const candidate = await inspectSession(ctx, session._id);
    if (!candidate) continue;
    if (
      candidate.status === "active" ||
      candidate.status === "starting" ||
      candidate.busy ||
      candidate.present
    ) {
      return { state: "wanted", repoId };
    }
    if (candidate.status === "stopping") stopping = true;
  }
  if (automationRuns.length > 0) {
    const { afterAgentMs } = resolveIdleThresholds(
      await ctx.db.query("appSettings").first(),
    );
    for (const run of automationRuns) {
      if (await automationRunWantsSandbox(ctx, run, afterAgentMs)) {
        return { state: "wanted", repoId };
      }
    }
  }
  return { state: stopping ? "stopping" : "closed", repoId };
}

async function automationRunWantsSandbox(
  ctx: QueryCtx,
  run: Doc<"automationRuns">,
  afterAgentMs: number,
): Promise<boolean> {
  if (await isTrackedWorkflowRunning(ctx, run.activeWorkflowId)) return true;
  const turn = await findLatestTurn(ctx, run._id);
  if (turn === null) return false;
  return turn.open || (turn.finishedAt ?? 0) + afterAgentMs > Date.now();
}

export const getSandboxOwnerState = internalQuery({
  args: { sandboxId: v.string() },
  returns: sandboxOwnerStateValidator,
  handler: async (ctx, args) =>
    (await resolveSandboxOwnerState(ctx, args.sandboxId)).state,
});

export const listLeakedSandboxes = internalQuery({
  args: { sandboxIds: v.array(v.string()) },
  returns: v.array(
    v.object({ sandboxId: v.string(), repoId: v.id("githubRepos") }),
  ),
  handler: async (ctx, args) => {
    const leaked: Array<{ sandboxId: string; repoId: Id<"githubRepos"> }> = [];
    for (const sandboxId of args.sandboxIds) {
      const owner = await resolveSandboxOwnerState(ctx, sandboxId);
      if (owner.state === "closed") {
        leaked.push({ sandboxId, repoId: owner.repoId });
      }
    }
    return leaked;
  },
});

/**
 * Internal: requests the stop. Decides again inside the mutation, so a turn, a
 * viewer or a settings change that came after the sweep's read wins. That also
 * makes a pause scheduled twice, or for a deadline that has since moved, a no-op.
 */
export const pause = internalMutation({
  args: sandboxActivityRefArgs,
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("sessions", args.entityId);
    const candidate = id ? await inspectSession(ctx, id) : null;
    if (!id || !candidate) return false;
    const thresholds = resolveIdleThresholds(
      await ctx.db.query("appSettings").first(),
    );
    const decision = decidePause(candidate, thresholds);
    if (decision.action === "skip") return false;
    console.log(
      `[sandboxIdlePause] pause kind=${args.kind} id=${args.entityId} idleMinutes=${decision.idleMinutes} lastUser=${new Date(candidate.lastUserActivityAt).toISOString()} lastAgent=${candidate.lastAgentFinishedAt === undefined ? "none" : new Date(candidate.lastAgentFinishedAt).toISOString()} lastSource=${candidate.lastUserActivitySource ?? "unknown"} lastUserId=${candidate.lastUserActivityUserId ?? "none"}`,
    );
    await requestSessionSandboxStop(ctx, id, {
      stopReason: { kind: "idle", idleMinutes: decision.idleMinutes },
    });
    return true;
  },
});

/**
 * Cron entry point (every `IDLE_SWEEP_MINUTES`). A no-op while the mode is
 * `off`, so deployments that never enable the setting see no behaviour change.
 * A deadline before the next sweep gets a pause scheduled for that moment. Not
 * when the last activity is `viewing`: only this sweep records that, so it can
 * be a whole interval old and the person may have left just now.
 */
export const run = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const thresholds = await ctx.runQuery(
      internal.sandboxIdlePause.getSettingsInternal,
      {},
    );
    if (thresholds.mode === "off") return null;

    const active = await ctx.runQuery(
      internal.sandboxAutoStop.listActiveSandboxes,
      {},
    );
    const refs: SandboxActivityRef[] = active.sessionIds.map((id) => ({
      kind: "session" as const,
      entityId: String(id),
    }));

    let busy = 0;
    let present = 0;
    let paused = 0;
    let scheduled = 0;
    for (const ref of refs) {
      const candidate = await ctx.runQuery(
        internal.sandboxIdlePause.inspectCandidate,
        ref,
      );
      if (!candidate) continue;
      if (candidate.present) {
        present += 1;
        await ctx.runMutation(internal._sandbox.activity.touchUser, {
          ...ref,
          source: "viewing",
          userId: candidate.presentUserId,
        });
        continue;
      }
      const decision = decidePause(candidate, thresholds);
      if (decision.action === "skip") {
        if (decision.reason === "busy") busy += 1;
        if (
          decision.reason === "within-grace" &&
          decision.deadline <= Date.now() + SCHEDULE_AHEAD_MS &&
          candidate.lastUserActivitySource !== "viewing"
        ) {
          await ctx.scheduler.runAt(
            decision.deadline,
            internal.sandboxIdlePause.pause,
            ref,
          );
          scheduled += 1;
        }
        continue;
      }
      if (paused >= MAX_PAUSES_PER_RUN) continue;
      const stopped = await ctx.runMutation(
        internal.sandboxIdlePause.pause,
        ref,
      );
      if (!stopped) continue;
      paused += 1;
    }
    console.log(
      `[sandboxIdlePause] sweep mode=${thresholds.mode} active=${refs.length} busy=${busy} present=${present} paused=${paused} scheduled=${scheduled}`,
    );
    return null;
  },
});
