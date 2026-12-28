import { openQuestion } from "./openQuestion";
import { turnPromptKind } from "./turnPrompt";
import {
  onTaskRunTurnClosed,
  onTaskRunTurnOpened,
  syncLastReplyFailure,
} from "../_agentTasks/taskRunStatus";
import { onCommentWorkStarted } from "../_projects/commentWork";
import { settleTaskOnTurnClose } from "../_agentTasks/settle";
import { TURN_BACKSTOP_ERROR } from "@eva/shared/agentTurnLimits";
import { isSilentReply } from "@eva/shared";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { TurnState } from "../validators";
import {
  canTransitionTurn,
  isTerminalTurnState,
  turnExceededAbsoluteLimit,
  shouldWriteTurnLeaseRenewal,
  turnLeaseDurationMs,
  turnLeaseExpiry,
  type TerminalTurnState,
} from "./turnLease";
import {
  activityRefForParentId,
  touchAgentFinished,
} from "../_sandbox/activity";
import { chatParentIdOf } from "./chatParent";
import { requestTurnEndWake } from "../_projects/turnEndWake";
import {
  holdFinishedTaskSession,
  releaseFinishedTaskSession,
} from "../_sessions/finishedTaskSession";
import { stampChatActivity } from "../chatReads";

export type TurnLeaseIdentity = {
  turnId: Id<"turns">;
  leaseGeneration: number;
};

export type TurnLeaseVerdict =
  | {
      status: "renewed";
      leaseExpiresAt: number;
      durationMs: number;
    }
  | {
      status: "terminal";
      reason:
        | "unknown_turn"
        | "closed"
        | "superseded"
        | "timeout"
        | "cancelled";
    };

export type CompletionTurnResolution =
  | { status: "current"; turn: Doc<"turns"> }
  | { status: "legacy" }
  | { status: "stale" };

export type TurnEntityId = Doc<"turns">["entityId"];

export type ChatTurnEntityId = Id<"sessionChats"> | Id<"sessions">;

export async function findOpenTurn(
  ctx: QueryCtx,
  entityId: TurnEntityId,
): Promise<Doc<"turns"> | null> {
  return await ctx.db
    .query("turns")
    .withIndex("by_entity_open", (q) =>
      q.eq("entityId", entityId).eq("open", true),
    )
    .first();
}

export async function findLatestTurn(
  ctx: QueryCtx,
  entityId: TurnEntityId,
): Promise<Doc<"turns"> | null> {
  return (
    (await findOpenTurn(ctx, entityId)) ??
    (await ctx.db
      .query("turns")
      .withIndex("by_entity_open", (q) =>
        q.eq("entityId", entityId).eq("open", false),
      )
      .order("desc")
      .first())
  );
}

/**
 * True when the chat's last answer came from another sandbox than its present one.
 * An agent's memory of a chat is in the sandbox, so this agent does not have it.
 * A command such as /goal goes to the agent bare, without the note about this, so
 * its turn does not count.
 */
export async function memoryIsInAnotherSandbox(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
  sandboxId: string | undefined,
): Promise<boolean> {
  const newestFirst = ctx.db
    .query("turns")
    .withIndex("by_entity_open", (q) => q.eq("entityId", chatId).eq("open", false))
    .order("desc");
  for await (const turn of newestFirst) {
    if (turn.state !== "done" || turn.promptKind === "command") continue;
    return turn.sandboxId !== undefined && turn.sandboxId !== sandboxId;
  }
  return false;
}

/**
 * The person who asked for a turn with their own message or click. A turn that an
 * agent or Eva started has none. A turn without `askedInPerson` is older than the field.
 */
export function askerInPerson(turn: Doc<"turns"> | null): Id<"users"> | undefined {
  return turn && turn.askedInPerson !== false ? turn.askedBy : undefined;
}

export async function findOpenSessionTurn(
  ctx: QueryCtx,
  sessionId: Id<"sessions">,
): Promise<Doc<"turns"> | null> {
  return await findOpenTurn(ctx, sessionId);
}

type OpenTurnFields = {
  streamingEntityId: string;
  placeholderMessageId?: Id<"messages">;
  replyTo?: Id<"messages">;
  askedBy?: Id<"users">;
  askedInPerson?: boolean;
  steeredBy?: Id<"users">[];
  taskRun?: Doc<"turns">["taskRun"];
  prompt?: string;
  daemonPrompt?: string;
  attachmentStorageIds?: Id<"_storage">[];
  model: Doc<"turns">["model"];
  sandboxId?: string;
  repoId: Id<"githubRepos">;
};

export async function openTurn(
  ctx: MutationCtx,
  params: OpenTurnFields & {
    entityId: TurnEntityId;
    sessionId?: Id<"sessions">;
  },
): Promise<Id<"turns">> {
  const now = Date.now();
  const previous = await findOpenTurn(ctx, params.entityId);
  if (previous) {
    await closeTurn(ctx, previous, "cancelled", {
      error: "Superseded by a newer turn",
    });
  }
  const pending = params.sessionId !== undefined && await openQuestion(ctx.db, String(params.entityId));
  const activityId = await ctx.db.insert("openTurnActivity", {
    unasked: pending ? undefined : true,
    entityId: params.entityId,
    sessionId: params.sessionId,
    repoId: params.repoId,
    taskRun: params.taskRun,
  });
  return await ctx.db.insert("turns", {
    activityId,
    entityId: params.entityId,
    sessionId: params.sessionId,
    streamingEntityId: params.streamingEntityId,
    state: "staged",
    open: true,
    turnStartedAt: now,
    leaseExpiresAt: turnLeaseExpiry({
      state: "staged",
      turnStartedAt: now,
      now,
    }),
    leaseGeneration: 0,
    placeholderMessageId: params.placeholderMessageId,
    replyTo: params.replyTo,
    askedBy: params.askedBy,
    askedInPerson: params.askedInPerson ?? false,
    steeredBy: params.steeredBy,
    promptKind: turnPromptKind(params.prompt, params.model),
    daemonPromptId: params.daemonPrompt === undefined
      ? undefined
      : await ctx.db.insert("daemonTurnPrompts", { prompt: params.daemonPrompt }),
    attachmentStorageIds: params.attachmentStorageIds,
    model: params.model,
    sandboxId: params.sandboxId,
    repoId: params.repoId,
    taskRun: params.taskRun,
  });
}

export async function openSessionChatTurn(
  ctx: MutationCtx,
  params: OpenTurnFields & {
    chatId: Id<"sessionChats">;
    sessionId: Id<"sessions">;
  },
): Promise<Id<"turns">> {
  const { chatId, sessionId, ...turn } = params;
  const turnId = await openTurn(ctx, { ...turn, entityId: chatId, sessionId });
  if (turn.taskRun !== undefined) {
    await onTaskRunTurnOpened(ctx, sessionId);
    await onCommentWorkStarted(ctx, sessionId);
  }
  await holdFinishedTaskSession(ctx, sessionId);
  return turnId;
}

export async function leaseSyntheticTurn(
  ctx: MutationCtx,
  turnId: Id<"turns">,
): Promise<TurnLeaseIdentity> {
  const turn = await ctx.db.get(turnId);
  if (!turn) throw new Error("Synthetic turn was not created");
  const lease = await acquireTurnLease(ctx, turn, "running");
  if (!lease) throw new Error("Synthetic turn lease was not acquired");
  return lease;
}

export async function claimStagedTurn(
  ctx: MutationCtx,
  turnId: Id<"turns">,
): Promise<
  | { status: "leased"; lease: TurnLeaseIdentity; turn: Doc<"turns"> }
  | { status: "drop" }
  | { status: "busy" }
> {
  const turn = await ctx.db.get(turnId);
  if (!turn || !turn.open || turn.state === "running") {
    return { status: "drop" };
  }
  const lease = await acquireTurnLease(ctx, turn, "running");
  return lease === null ? { status: "busy" } : { status: "leased", lease, turn };
}

export async function runningLeaseTurn(
  ctx: MutationCtx,
  lease: TurnLeaseIdentity,
): Promise<Doc<"turns"> | null> {
  const turn = await ctx.db.get(lease.turnId);
  return (
    turn?.open === true &&
    turn.state === "running" &&
    turn.leaseGeneration === lease.leaseGeneration
  ) ? turn : null;
}

export async function bindTurnWorkflow(
  ctx: MutationCtx,
  turnId: Id<"turns">,
  workflowId: string,
): Promise<void> {
  const turn = await ctx.db.get(turnId);
  if (!turn || !turn.open) return;
  await ctx.db.patch(turnId, { workflowId });
}

export async function advanceTurn(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  state: Exclude<TurnState, TerminalTurnState>,
  patch: { sandboxId?: string } = {},
): Promise<void> {
  if (!turn.open || !canTransitionTurn(turn.state, state)) return;
  const now = Date.now();
  await ctx.db.patch(turn._id, {
    state,
    leaseExpiresAt: turnLeaseExpiry({
      state,
      turnStartedAt: turn.turnStartedAt,
      now,
    }),
    ...(patch.sandboxId !== undefined ? { sandboxId: patch.sandboxId } : {}),
  });
}

export async function acquireTurnLease(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  state: "launching" | "running",
  patch: { sandboxId?: string } = {},
): Promise<TurnLeaseIdentity | null> {
  if (!turn.open || !canTransitionTurn(turn.state, state)) return null;
  const leaseGeneration = turn.leaseGeneration + 1;
  const now = Date.now();
  await ctx.db.patch(turn._id, {
    state,
    leaseGeneration,
    promptKind: turn.promptKind ?? turnPromptKind(turn.prompt, turn.model),
    prompt: undefined,
    leaseExpiresAt: turnLeaseExpiry({
      state,
      turnStartedAt: turn.turnStartedAt,
      now,
    }),
    ...(patch.sandboxId !== undefined ? { sandboxId: patch.sandboxId } : {}),
  });
  return { turnId: turn._id, leaseGeneration };
}

export async function renewTurnLease(
  ctx: MutationCtx,
  params: {
    turnId: string;
    leaseGeneration: number;
    streamingEntityId?: string;
  },
): Promise<TurnLeaseVerdict> {
  const turnId = ctx.db.normalizeId("turns", params.turnId);
  if (!turnId) return { status: "terminal", reason: "unknown_turn" };
  const turn = await ctx.db.get(turnId);
  if (!turn) return { status: "terminal", reason: "unknown_turn" };
  if (!turn.open || isTerminalTurnState(turn.state)) {
    return {
      status: "terminal",
      reason: turn.state === "cancelled" ? "cancelled" : "closed",
    };
  }
  if (
    params.streamingEntityId !== undefined &&
    params.streamingEntityId !== turn.streamingEntityId
  ) {
    return { status: "terminal", reason: "unknown_turn" };
  }
  if (turn.leaseGeneration !== params.leaseGeneration) {
    return { status: "terminal", reason: "superseded" };
  }
  const now = Date.now();
  if (turnExceededAbsoluteLimit(turn.turnStartedAt, now)) {
    await closeTurn(ctx, turn, "error", {
      error: TURN_BACKSTOP_ERROR,
    });
    return { status: "terminal", reason: "timeout" };
  }
  const state = turn.state === "finalizing" ? "finalizing" : "running";
  const durationMs = turnLeaseDurationMs(state);
  if (
    turn.silentSince === undefined &&
    !shouldWriteTurnLeaseRenewal({
      currentState: turn.state,
      nextState: state,
      leaseExpiresAt: turn.leaseExpiresAt,
      now,
      durationMs,
    })
  ) {
    return {
      status: "renewed",
      leaseExpiresAt: turn.leaseExpiresAt,
      durationMs,
    };
  }
  const leaseExpiresAt = turnLeaseExpiry({
    state,
    turnStartedAt: turn.turnStartedAt,
    now,
  });
  await ctx.db.patch(turn._id, {
    state,
    leaseExpiresAt,
    silentSince: undefined,
  });
  if (turn.sandboxId !== undefined) {
    await ctx.scheduler.runAfter(0, internal.sandbox.extendSandboxDeadline, {
      sandboxId: turn.sandboxId,
      repoId: turn.repoId,
      durationMs: durationMs * 2,
    });
  }
  return { status: "renewed", leaseExpiresAt, durationMs };
}

export async function graceExpiredTurnLease(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  now: number,
): Promise<void> {
  if (!turn.open || isTerminalTurnState(turn.state)) return;
  if (turnExceededAbsoluteLimit(turn.turnStartedAt, now)) {
    await closeTurn(ctx, turn, "error", {
      error: TURN_BACKSTOP_ERROR,
    });
    return;
  }
  await ctx.db.patch(turn._id, {
    leaseExpiresAt: turnLeaseExpiry({
      state: turn.state,
      turnStartedAt: turn.turnStartedAt,
      now,
    }),
    silentSince: turn.silentSince ?? now,
  });
}

export async function resolveCompletionTurn(
  ctx: MutationCtx,
  params: {
    entityId: TurnEntityId;
    turnId?: string;
    leaseGeneration?: number;
    placeholderMessageId?: Id<"messages">;
  },
): Promise<CompletionTurnResolution> {
  const current = await findOpenTurn(ctx, params.entityId);
  if (params.turnId === undefined || params.leaseGeneration === undefined) {
    return current ? { status: "stale" } : { status: "legacy" };
  }
  const turnId = ctx.db.normalizeId("turns", params.turnId);
  if (
    !current ||
    current._id !== turnId ||
    current.leaseGeneration !== params.leaseGeneration ||
    (params.placeholderMessageId !== undefined &&
      params.placeholderMessageId !== current.placeholderMessageId)
  ) {
    return { status: "stale" };
  }
  return { status: "current", turn: current };
}

export function isSupersededChatResult(
  turn: Doc<"turns"> | null,
  activeWorkflowId: string | undefined,
): boolean {
  return (
    turn !== null &&
    !turn.open &&
    activeWorkflowId !== undefined &&
    activeWorkflowId !== turn.workflowId
  );
}

export async function closeTurn(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  state: TerminalTurnState,
  patch: { error?: string } = {},
): Promise<void> {
  const current = await ctx.db.get(turn._id);
  if (!current?.open || !canTransitionTurn(current.state, state)) return;
  const finishedAt = Date.now();
  const closed = {
    state,
    open: false,
    daemonPromptId: undefined,
    prompt: undefined,
    activityId: undefined,
    pendingActivity: undefined,
    finishedAt,
    ...(patch.error !== undefined ? { error: patch.error } : {}),
  };
  if (current.daemonPromptId) await ctx.db.delete(current.daemonPromptId);
  if (current.activityId) await ctx.db.delete(current.activityId);
  if (current.pendingActivity) await ctx.db.delete(current.pendingActivity.id);
  await ctx.db.patch(turn._id, closed);
  const ended = { ...current, ...closed };
  if (ended.taskRun !== undefined) {
    await onTaskRunTurnClosed(ctx, ended, state, finishedAt);
  }
  if (ended.sessionId !== undefined) {
    const session = await ctx.db.get(ended.sessionId);
    if (session?.workStatus !== undefined &&
        (session.lastReplyFailedRun !== false || (ended.taskRun !== undefined && state === "error"))) {
      await syncLastReplyFailure(ctx, session);
    }
    if (session) await settleTaskOnTurnClose(ctx, session);
    await releaseFinishedTaskSession(ctx, ended.sessionId);
    await requestTurnEndWake(ctx, ended, state);
  }
  const chatParentId =
    chatParentIdOf(ctx.db, turn.entityId);
  const reply =
    turn.placeholderMessageId === undefined
      ? null
      : await ctx.db.get(turn.placeholderMessageId);
  if (chatParentId && !(reply !== null && isSilentReply(reply))) {
    await stampChatActivity(ctx, chatParentId, {
      lastTurnFinishedAt: finishedAt,
    });
  }
  const activityRef = activityRefForParentId(
    ctx.db,
    turn.sessionId ?? turn.entityId,
  );
  if (activityRef) await touchAgentFinished(ctx, activityRef, finishedAt);
}

export async function closeOpenTurn(
  ctx: MutationCtx,
  entityId: TurnEntityId,
  state: TerminalTurnState,
  patch: { error?: string } = {},
): Promise<void> {
  const turn = await findOpenTurn(ctx, entityId);
  if (turn) await closeTurn(ctx, turn, state, patch);
}

export async function closeTurnForWorkflow(
  ctx: MutationCtx,
  entityId: TurnEntityId,
  workflowId: string,
  state: TerminalTurnState,
  patch: { error?: string } = {},
): Promise<void> {
  const turn = await findOpenTurn(ctx, entityId);
  if (!turn || turn.workflowId !== workflowId) return;
  await closeTurn(ctx, turn, state, patch);
}

export async function settleAgentTurnCompletion(
  ctx: MutationCtx,
  params: {
    entityId: TurnEntityId;
    turnId?: string;
    leaseGeneration?: number;
    success: boolean;
    error: string | null;
  },
): Promise<Doc<"turns"> | null> {
  const resolution = await resolveCompletionTurn(ctx, params);
  if (resolution.status !== "current") return null;
  await closeTurn(
    ctx,
    resolution.turn,
    params.success ? "done" : "error",
    params.success ? {} : { error: params.error ?? "Agent failed" },
  );
  return resolution.turn;
}
