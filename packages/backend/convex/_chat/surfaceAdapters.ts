import { inactiveSandboxPatch } from "../_sandbox/startup";
import { TURN_BACKSTOP_ERROR, TURN_BACKSTOP_MS } from "@eva/shared/agentTurnLimits";
import type { Id } from "../_generated/dataModel";
import type {
  DatabaseReader,
  MutationCtx,
  QueryCtx,
} from "../_generated/server";
import { openTurnWorkflowId } from "./turnProjection";
import { internal } from "../_generated/api";
import {
  getAIModelProvider,
  normalizeAIModel,
  usesChatDaemon,
} from "../validators";
import type { WorkflowId } from "@convex-dev/workflow";
import { STALL_ALERT_TEXT } from "./stallRetry";
import { agentJobOwner, type AgentJobOwner } from "../_agentJobs/owner";
import { markAllRunningExited } from "../backgroundProcesses";
import {
  loadSessionChat,
  sessionChatStreamingEntityId,
  type SessionChatContext,
} from "../_sessionChats/helpers";

export type ChatAlert = { text: string; detail?: string };

export type ChatEntityId = Id<"sessionChats">;

export type ChatSurfaceAdapter<TId extends ChatEntityId, TEntity> = {
  kind: "sessionChat";
  logLabel: string;
  idLogLabel: string;
  parseId: (db: DatabaseReader, raw: string) => TId | null;
  getEntity: (ctx: MutationCtx, id: TId) => Promise<TEntity | null>;
  activeWorkflowId: (
    entity: TEntity,
    ctx: QueryCtx,
  ) => string | undefined | Promise<string | undefined>;
  streamingEntityId: (id: TId) => string;
  parseStreamingEntityId: (
    db: DatabaseReader,
    streamingEntityId: string,
  ) => TId | null;
  extraStreamingClears: (id: TId) => string[];
  syntheticTurnMessageId: (entity: TEntity) => Id<"messages"> | undefined;
  sandboxId: (entity: TEntity) => string | undefined;
  repoId: (entity: TEntity) => Id<"githubRepos"> | undefined;
  interrupt: (ctx: MutationCtx, entity: TEntity) => Promise<void>;
  release: (
    ctx: MutationCtx,
    id: TId,
    opts: { sandboxStopped: boolean },
  ) => Promise<void>;
  finalizeOrphanTurn: (ctx: MutationCtx, id: TId) => Promise<void>;
  afterStallFinalize: (
    ctx: MutationCtx,
    id: TId,
    turnId: Id<"turns">,
  ) => Promise<void>;
  alerts: {
    timeout: ChatAlert;
    sandboxStopped: (staleSeconds: number) => ChatAlert;
    stalled: (
      staleSeconds: number,
      phase: string,
      thresholdSeconds: number,
    ) => ChatAlert;
  };
};

export function stalledAlert(
  staleSeconds: number,
  phase: string,
  thresholdSeconds: number,
): ChatAlert {
  return {
    text: STALL_ALERT_TEXT,
    detail: `No lease renewal for ${staleSeconds}s (phase: ${phase}, running lease: ${thresholdSeconds}s). The agent process stopped heartbeating. The sandbox was preserved — any committed work is intact. Eva retries the stalled turn once.`,
  };
}

const timeoutAlert: ChatAlert = {
  text: "Execution timed out.",
  detail: `${TURN_BACKSTOP_ERROR}.`,
};

const sessionChatAdapter: ChatSurfaceAdapter<
  Id<"sessionChats">,
  SessionChatContext
> = {
  kind: "sessionChat",
  logLabel: "session-chat",
  idLogLabel: "chatId",
  parseId: (db, raw) => db.normalizeId("sessionChats", raw),
  getEntity: (ctx, id) => loadSessionChat(ctx.db, id),
  activeWorkflowId: ({ chat }, ctx) => openTurnWorkflowId(ctx, chat._id),
  streamingEntityId: (id) => sessionChatStreamingEntityId(id),
  parseStreamingEntityId: (db, streamingEntityId) =>
    db.normalizeId("sessionChats", streamingEntityId),
  extraStreamingClears: () => [],
  syntheticTurnMessageId: ({ chat }) => chat.syntheticTurnMessageId,
  sandboxId: ({ session }) => session.sandboxId,
  repoId: ({ session }) => session.repoId,
  interrupt: async (ctx, { chat, session }) => {
    const model = normalizeAIModel(chat.lastModel);
    if (getAIModelProvider(model) === "claude") {
      await ctx.db.patch(chat._id, { cancelRequestedAt: Date.now() });
    } else if (session.sandboxId && usesChatDaemon(model)) {
      await ctx.scheduler.runAfter(0, internal.sandbox.killEntityDaemon, {
        sandboxId: session.sandboxId,
        repoId: session.repoId,
        entityIdField: "chatId",
        entityId: String(chat._id),
      });
    } else if (session.sandboxId) {
      await ctx.scheduler.runAfter(0, internal.sandbox.killSandboxProcess, {
        sandboxId: session.sandboxId,
        repoId: session.repoId,
      });
    }
  },
  release: async (ctx, id, opts) => {
    await ctx.db.patch(id, {
      syntheticTurnMessageId: undefined,
      pendingTurn: undefined,
      updatedAt: Date.now(),
    });
    if (opts.sandboxStopped) {
      const chat = await ctx.db.get(id);
      const session = chat ? await ctx.db.get(chat.sessionId) : null;
      if (session?.status === "active") {
        await markAllRunningExited(ctx.db, session._id);
        await ctx.db.patch(session._id, inactiveSandboxPatch("closed"));
      }
    }
  },
  finalizeOrphanTurn: async (ctx, id) => {
    await ctx.db.patch(id, {
      syntheticTurnMessageId: undefined,
      updatedAt: Date.now(),
    });
  },
  afterStallFinalize: async (ctx, id, turnId) => {
    await ctx.scheduler.runAfter(
      0,
      internal._sessions.execution.retryStalledSessionTurn,
      { chatId: id, turnId, sandboxStopped: false },
    );
  },
  alerts: {
    timeout: timeoutAlert,
    sandboxStopped: (staleSeconds) => ({
      text: "Sandbox stopped while this turn was running.",
      detail: `The sandbox VM is no longer running — it likely hit its runtime limit or was stopped outside Eva (no heartbeat for ${staleSeconds}s). The session is now closed; committed work is preserved. Send a new message or start the sandbox to continue.`,
    }),
    stalled: stalledAlert,
  },
};

export const chatSurfaceAdapters = [sessionChatAdapter] as const;

export { sessionChatAdapter };

export type ChatAdapterVisitor<R> = <TId extends ChatEntityId, TEntity>(
  adapter: ChatSurfaceAdapter<TId, TEntity>,
  id: TId,
) => R;

export type AgentTurnOwner = AgentJobOwner;

export type TurnAdapterVisitor<R> = {
  chat: ChatAdapterVisitor<R>;
  agent: (owner: AgentTurnOwner) => R;
};

export function turnAdapterForEntity<R>(
  db: DatabaseReader,
  turn: { entityId: string },
  visit: TurnAdapterVisitor<R>,
): R | null {
  const chatId = sessionChatAdapter.parseId(db, turn.entityId);
  if (chatId) return visit.chat(sessionChatAdapter, chatId);
  const owner = agentJobOwner(db, turn.entityId);
  return owner ? visit.agent(owner) : null;
}

export async function trackSessionChatWorkflow(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  workflowId: WorkflowId,
  timeoutMs: number = TURN_BACKSTOP_MS,
): Promise<void> {
  await ctx.scheduler.runAfter(
    timeoutMs,
    internal.workflowWatchdog.handleStaleSessionChat,
    { chatId, workflowId: String(workflowId) },
  );
}
