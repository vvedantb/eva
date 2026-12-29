import { v, type Infer } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { filterActiveEntities } from "../numId";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { findChatForPrUrl, type PrChat } from "../_github/evaPrOwnership";
import {
  automationAction,
  automationTrigger,
  resolveAutomationDoc,
} from "../_automations/systemAutomations";
import { insertAutomationTask } from "../_automations/findings";
import {
  ALERT_DEDUPE_WINDOW_MS,
  ciPassedValidator,
  EVENT_DEBOUNCE_MS,
  FIX_HOLD_MS,
  MAX_MAIN_CI_FIXES,
  repoEventKey,
  repoEventTargetUrl,
  alertValidator,
  repoEventValidator,
  STALE_EVENT_RUN_MS,
  STALE_WAITING_RUN_MS,
  triggerHasEvent,
  triggerMatchesEvent,
  prEventHeadSha,
  type RepoEvent,
} from "./events";
import { MAX_CI_FIX_ATTEMPTS } from "./messages";
import { pickOnePerPreset } from "./select";
import { insertAutomationRun, isTerminalRunStatus, updateRunBadge } from "../_automations/runStatus";
import { syncCheckRunLater } from "../_automations/checkRun";
import { findReposByOwnerAndName } from "../_githubRepos/helpers";
import { chatEntityKindValidator } from "../_validators/enums";
import { fireRoutineEvents } from "../_projects/routineRun";
import { createNotification } from "../notifications";
import { repoBasePath } from "@eva/shared";

function headShaList(headSha: string | undefined): string[] | undefined {
  return headSha === undefined ? undefined : [headSha];
}

async function runsForTarget(
  db: DatabaseReader,
  automationId: Id<"automations">,
  targetUrl: string,
): Promise<Array<Doc<"automationRuns">>> {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("automationRuns")
      .withIndex("by_automation_and_targetUrl", (q) =>
        q.eq("automationId", automationId).eq("targetUrl", targetUrl),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

function countCiAttempts(runs: ReadonlyArray<Doc<"automationRuns">>): number {
  return runs.filter(
    (run) =>
      run.eventKind === "ci_failed" &&
      run.status === "success" &&
      run.superseded !== true,
  ).length;
}

async function runsForKey(
  db: DatabaseReader,
  automationId: Id<"automations">,
  eventKey: string,
): Promise<Array<Doc<"automationRuns">>> {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("automationRuns")
      .withIndex("by_automation_and_eventKey", (q) =>
        q.eq("automationId", automationId).eq("eventKey", eventKey),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

async function hasOpenFix(
  db: DatabaseReader,
  run: Doc<"automationRuns">,
): Promise<boolean> {
  if (
    (run.eventKind !== "deploy_failed" && run.eventKind !== "main_ci_failed") ||
    run.eventKey === undefined
  ) {
    return false;
  }
  const since = Date.now() - FIX_HOLD_MS;
  const runs = await runsForKey(db, run.automationId, run.eventKey);
  const sessions = await Promise.all(
    runs.flatMap(({ createdSessionId, startedAt }) =>
      createdSessionId === undefined || startedAt < since
        ? []
        : [db.get(createdSessionId)],
    ),
  );
  return sessions.some(
    (session) =>
      session !== null &&
      session.deletedAt === undefined &&
      session.archive === undefined &&
      session.workStatus !== "done",
  );
}

async function shouldQueue(
  ctx: MutationCtx,
  automation: Doc<"automations">,
  event: RepoEvent,
  eventKey: string,
  chat: PrChat | null,
): Promise<boolean> {
  const sameKey = await runsForKey(ctx.db, automation._id, eventKey);
  const waiting = sameKey.find((run) => run.status === "queued");
  if (waiting !== undefined) {
    const headSha = prEventHeadSha(event);
    if (headSha !== undefined) {
      await ctx.db.patch(waiting._id, {
        headSha,
        headShas: [...(waiting.headShas ?? []), headSha],
      });
    }
    return false;
  }
  if (event.kind === "production_alert") {
    const since = Date.now() - ALERT_DEDUPE_WINDOW_MS;
    return !sameKey.some((run) => run.startedAt >= since);
  }
  if (event.kind === "issue_labeled") {
    return !sameKey.some(
      (run) => run.createdSessionId !== undefined || run.status === "running",
    );
  }
  if (
    event.kind === "ci_failed" &&
    sameKey.some((run) => run.status === "running" || run.status === "success")
  ) {
    return false;
  }

  if (automationAction(automation) !== "route_to_pr_chat") return true;
  if (event.kind !== "ci_failed" && event.kind !== "pr_feedback") return false;
  if (chat === null) return false;
  if (event.kind === "ci_failed") {
    const runs = await runsForTarget(ctx.db, automation._id, event.prUrl);
    return countCiAttempts(runs) <= MAX_CI_FIX_ATTEMPTS;
  }
  return true;
}

export const dispatch = internalMutation({
  args: { event: repoEventValidator },
  returns: v.null(),
  handler: async (ctx, { event }) => {
    await fireRoutineEvents(ctx, event);
    const repos = await findReposByOwnerAndName(ctx.db, event);

    const matched: Array<{
      automation: Doc<"automations">;
      repo: Doc<"githubRepos">;
    }> = [];
    for (const repo of repos) {
      const automations = filterActiveEntities(
        await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("automations")
            .withIndex("by_repo_and_enabled", (q) =>
              q.eq("repoId", repo._id).eq("enabled", true),
            )
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        ),
      );
      for (const automation of automations) {
        if (triggerMatchesEvent(automationTrigger(automation), event)) {
          matched.push({ automation, repo });
        }
      }
    }
    if (matched.length === 0) return null;

    const chat =
      event.kind === "ci_failed" || event.kind === "pr_feedback"
        ? await findChatForPrUrl(ctx, event.prUrl)
        : null;
    const picks = pickOnePerPreset(
      matched.map(({ automation, repo }) => ({
        automationId: automation._id,
        systemKey: automation.systemKey,
        action: automationAction(automation),
        repoId: repo._id,
        isRootRow: repo.parentRepoId === undefined,
      })),
      chat?.repoId,
    );

    for (const pick of picks) {
      const match = matched.find(
        ({ automation }) => automation._id === pick.automationId,
      );
      if (match === undefined) continue;
      await queueEventRun(ctx, match.automation, event, chat);
    }
    return null;
  },
});

async function queueEventRun(
  ctx: MutationCtx,
  automation: Doc<"automations">,
  event: RepoEvent,
  chat: PrChat | null,
): Promise<boolean> {
  const eventKey = repoEventKey(event);
  if (!(await shouldQueue(ctx, automation, event, eventKey, chat))) {
    return false;
  }
  const runId = await insertAutomationRun(ctx.db, {
    automationId: automation._id,
    repoId: automation.repoId,
    status: "queued",
    startedAt: Date.now(),
    acknowledged: false,
    eventKind: event.kind,
    eventKey,
    targetUrl: repoEventTargetUrl(event),
    headSha: prEventHeadSha(event),
    headShas: headShaList(prEventHeadSha(event)),
  });
  const debounce = EVENT_DEBOUNCE_MS[event.kind];
  await ctx.scheduler.runAfter(
    debounce,
    internal._automationEvents.flush.flush,
    { runId, event },
  );
  await ctx.scheduler.runAfter(
    debounce +
      (automationAction(automation) === "run"
        ? STALE_WAITING_RUN_MS
        : STALE_EVENT_RUN_MS),
    internal._automationEvents.dispatch.expireEventRun,
    { runId },
  );
  return true;
}

export const receiveAlert = internalMutation({
  args: {
    automationId: v.string(),
    secretHash: v.union(v.string(), v.null()),
    alert: v.union(alertValidator, v.null()),
  },
  returns: v.union(
    v.literal("queued"),
    v.literal("deduped"),
    v.literal("ignored"),
    v.literal("unauthorized"),
    v.literal("not_found"),
  ),
  handler: async (ctx, { automationId, secretHash, alert }) => {
    const id = ctx.db.normalizeId("automations", automationId);
    const stored = id === null ? null : await ctx.db.get(id);
    if (stored === null || stored.deletedAt !== undefined) return "not_found";
    if (!triggerHasEvent(automationTrigger(stored), "production_alert")) {
      return "not_found";
    }
    if (
      secretHash === null ||
      stored.alertSecretHash === undefined ||
      stored.alertSecretHash !== secretHash
    ) {
      return "unauthorized";
    }
    if (alert === null || !stored.enabled) return "ignored";
    const repo = await ctx.db.get(stored.repoId);
    if (repo === null) return "not_found";
    const queued = await queueEventRun(
      ctx,
      stored,
      { ...alert, owner: repo.owner, name: repo.name },
      null,
    );
    return queued ? "queued" : "deduped";
  },
});

export const expireEventRun = internalMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.activeWorkflowId !== undefined) return null;
    if (run.status !== "queued" && run.status !== "running") return null;
    await ctx.db.patch(runId, {
      status: "error",
      error: "Timed out before it finished",
      finishedAt: Date.now(),
    });
    await updateRunBadge(ctx.db, { ...run, status: "error" });
    await syncCheckRunLater(ctx, run);
    return null;
  },
});

export const claimEventRun = internalMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.boolean(),
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.status !== "queued") return false;
    await ctx.db.patch(runId, { status: "running" });
    return true;
  },
});

export const settleEventRun = internalMutation({
  args: {
    runId: v.id("automationRuns"),
    status: v.union(
      v.literal("success"),
      v.literal("error"),
      v.literal("cancelled"),
    ),
    message: v.string(),
    eventCursor: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, { runId, status, message, eventCursor }) => {
    const run = await ctx.db.get(runId);
    if (!run) return null;
    if (isTerminalRunStatus(run.status)) {
      if (eventCursor !== undefined) await ctx.db.patch(runId, { eventCursor });
      return null;
    }
    await ctx.db.patch(runId, {
      status,
      finishedAt: Date.now(),
      ...(status === "error" ? { error: message } : { resultSummary: message }),
      ...(eventCursor === undefined ? {} : { eventCursor }),
    });
    await updateRunBadge(ctx.db, { ...run, status });
    return null;
  },
});

/** Ends a waiting run whose automation was switched off or removed. */
export const dropUnrunnableRun = internalMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.status !== "queued") return null;
    await ctx.db.patch(runId, {
      status: "cancelled",
      finishedAt: Date.now(),
      resultSummary: "Automation is disabled or its repo is gone",
    });
    await syncCheckRunLater(ctx, run);
    return null;
  },
});

const prChatValidator = v.object({
  kind: chatEntityKindValidator,
  id: v.string(),
  numId: v.optional(v.number()),
});

export const getFlushContext = internalQuery({
  args: { runId: v.id("automationRuns") },
  returns: v.union(
    v.null(),
    v.object({
      action: v.union(
        v.literal("run"),
        v.literal("route_to_pr_chat"),
        v.literal("create_task"),
      ),
      title: v.string(),
      instructions: v.string(),
      installationId: v.number(),
      repoOwner: v.string(),
      repoName: v.string(),
      rootDirectory: v.string(),
      runStartedAt: v.number(),
      chat: v.union(v.null(), prChatValidator),
      clerkUserId: v.union(v.null(), v.string()),
      ciAttempts: v.number(),
      feedbackCursor: v.union(v.null(), v.number()),
      siblingRunning: v.boolean(),
    }),
  ),
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run || run.status !== "queued") return null;
    const stored = await ctx.db.get(run.automationId);
    if (!stored || !stored.enabled || stored.deletedAt !== undefined) {
      return null;
    }
    const repo = await ctx.db.get(stored.repoId);
    if (!repo) return null;
    const automation = resolveAutomationDoc(stored);
    const action = automationAction(automation);

    const chat =
      action === "route_to_pr_chat" && run.targetUrl !== undefined
        ? await findChatForPrUrl(ctx, run.targetUrl)
        : null;
    const chatUser = chat ? await ctx.db.get(chat.userId) : null;

    const siblings =
      action === "route_to_pr_chat" && run.targetUrl !== undefined
        ? await runsForTarget(ctx.db, automation._id, run.targetUrl)
        : [];
    const feedbackCursor = siblings.reduce<number | null>(
      (newest, other) =>
        other.eventCursor !== undefined
          ? Math.max(newest ?? 0, other.eventCursor)
          : newest,
      null,
    );

    return {
      action,
      title: automation.title,
      instructions: automation.description,
      installationId: repo.installationId,
      repoOwner: repo.owner,
      repoName: repo.name,
      rootDirectory: repo.rootDirectory ?? "",
      runStartedAt: run.startedAt,
      chat: chat
        ? { kind: chat.kind, id: String(chat.id), numId: chat.numId }
        : null,
      clerkUserId: chatUser?.clerkId ?? null,
      ciAttempts: countCiAttempts(siblings),
      feedbackCursor,
      siblingRunning: siblings.some(
        (other) =>
          other._id !== runId &&
          other.status === "running" &&
          other.activeWorkflowId === undefined,
      ),
    };
  },
});

export const createTaskForEvent = internalMutation({
  args: {
    runId: v.id("automationRuns"),
    title: v.string(),
    description: v.string(),
  },
  returns: v.union(
    v.null(),
    v.object({ sessionId: v.id("sessions"), numId: v.number() }),
  ),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run || run.status !== "running" || run.createdSessionId !== undefined) {
      return null;
    }
    const automation = await ctx.db.get(run.automationId);
    const repo = automation ? await ctx.db.get(automation.repoId) : null;
    if (!automation || !repo) return null;
    if (await hasOpenFix(ctx.db, run)) return null;
    return await openTask(ctx, { run, automation, repo, ...args });
  },
});

async function openTask(
  ctx: MutationCtx,
  params: {
    run: Doc<"automationRuns">;
    automation: Doc<"automations">;
    repo: Doc<"githubRepos">;
    title: string;
    description: string;
  },
): Promise<{ sessionId: Id<"sessions">; numId: number }> {
  const { run, automation, repo, title, description } = params;
  const { sessionId, numId } = await insertAutomationTask(ctx, {
    automation,
    repo,
    userId: automation.createdBy,
    title,
    description,
  });
  await ctx.db.patch(run._id, { createdSessionId: sessionId });
  if (automation.autoStartTasks !== false) {
    await ctx.scheduler.runAfter(0, internal.automations.autoStartTask, {
      sessionId,
      userId: automation.createdBy,
    });
  }
  return { sessionId, numId };
}

const mainCiFixValidator = v.union(
  v.object({ kind: v.literal("started"), numId: v.number() }),
  v.object({ kind: v.literal("fix_open") }),
  v.object({ kind: v.literal("gave_up") }),
);

/** One fix session at a time, and at most `MAX_MAIN_CI_FIXES` for one check. */
export const startMainCiFix = internalMutation({
  args: {
    runId: v.id("automationRuns"),
    title: v.string(),
    description: v.string(),
    failedChecks: v.array(v.string()),
  },
  returns: mainCiFixValidator,
  handler: async (ctx, args): Promise<Infer<typeof mainCiFixValidator>> => {
    const run = await ctx.db.get(args.runId);
    const automation = run ? await ctx.db.get(run.automationId) : null;
    const repo = automation ? await ctx.db.get(automation.repoId) : null;
    if (!run || run.eventKey === undefined || !automation || !repo) {
      throw new Error("The automation or its repo is gone");
    }
    if (await hasOpenFix(ctx.db, run)) return { kind: "fix_open" };

    const { failedChecks } = args;
    const since = Date.now() - FIX_HOLD_MS;
    const earlier = (
      await runsForKey(ctx.db, run.automationId, run.eventKey)
    ).flatMap(({ ciFix, startedAt }) =>
      ciFix !== undefined &&
      startedAt >= since &&
      ciFix.failedChecks.some((name) => failedChecks.includes(name))
        ? [ciFix.kind]
        : [],
    );
    if (
      earlier.filter((kind) => kind === "started").length >= MAX_MAIN_CI_FIXES
    ) {
      await ctx.db.patch(run._id, { ciFix: { kind: "gave_up", failedChecks } });
      if (!earlier.includes("gave_up")) {
        await createNotification(ctx, {
          userId: automation.createdBy,
          title: `CI is still red on ${repo.owner}/${repo.name}`,
          message: `Eva stopped after ${MAX_MAIN_CI_FIXES} fixes for: ${failedChecks.join(", ")}`,
          repoId: repo._id,
          href:
            automation.numId === undefined
              ? undefined
              : `${repoBasePath(repo)}/automations/${automation.numId}/latest`,
          urgency: "high",
        });
      }
      return { kind: "gave_up" };
    }

    await ctx.db.patch(run._id, { ciFix: { kind: "started", failedChecks } });
    const { numId } = await openTask(ctx, { run, automation, repo, ...args });
    return { kind: "started", numId };
  },
});

export const noteCiPassed = internalMutation({
  args: { passed: ciPassedValidator },
  returns: v.null(),
  handler: async (ctx, { passed }) => {
    const repos = await findReposByOwnerAndName(ctx.db, passed);
    const automationIds: Array<Id<"automations">> = [];
    let installationId: number | null = null;
    for (const repo of repos) {
      const automations = await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("automations")
          .withIndex("by_repo_and_enabled", (q) =>
            q.eq("repoId", repo._id).eq("enabled", true),
          )
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      for (const automation of automations) {
        if (!triggerHasEvent(automationTrigger(automation), "ci_failed")) {
          continue;
        }
        const runs = await runsForTarget(ctx.db, automation._id, passed.prUrl);
        if (countCiAttempts(runs) === 0) continue;
        automationIds.push(automation._id);
        installationId = repo.installationId;
      }
    }
    if (installationId === null) return null;
    await ctx.scheduler.runAfter(
      0,
      internal._automationEvents.flush.confirmCiGreen,
      { passed, automationIds, installationId },
    );
    return null;
  },
});

export const resetCiAttempts = internalMutation({
  args: {
    automationIds: v.array(v.id("automations")),
    prUrl: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { automationIds, prUrl }) => {
    for (const automationId of automationIds) {
      for (const run of await runsForTarget(ctx.db, automationId, prUrl)) {
        if (run.eventKind === "ci_failed" && run.superseded !== true) {
          await ctx.db.patch(run._id, { superseded: true });
        }
      }
    }
    return null;
  },
});
