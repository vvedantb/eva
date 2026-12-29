import type { Infer } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import type { runModeValidator } from "../validators";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { patchTaskState, reconcileTaskCloseTimes } from "./closeTimes";
import { ensureMainChat, findMainChat } from "../_sessionChats/helpers";
import { loadWorkSession, type WorkSession } from "../_sessions/record";
import { closeTaskReports, findOpenAsk } from "../_projects/reports";
import { queueTaskRunMessage, type TurnSettings } from "../_sessions/execution";
import { buildTaskRunPrompt } from "../_agentTasks/workflowQueries";
import { evaChatSettings, takesEvaSettings } from "../_projects/projectAccount";
import { setTaskLastRunStartedAt, taskLastRunStartedAt } from "./runSummary";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { refuseControlChat } from "../_auth/computerControl";
import { hasActiveTaskRun } from "./taskRunStatus";
import type { CoordinatorLink } from "../_projects/exchange";

type TaskRunMode = Infer<typeof runModeValidator>;

async function attachmentsAddedSince(
  ctx: MutationCtx,
  session: WorkSession,
  previousRunStartedAt: number | undefined,
): Promise<Id<"_storage">[]> {
  const ids = session.attachmentStorageIds ?? [];
  if (previousRunStartedAt === undefined || ids.length === 0) return ids;
  const blobs = await Promise.all(
    ids.map((id) => ctx.db.system.get("_storage", id)),
  );
  return ids.filter(
    (_id, index) => (blobs[index]?._creationTime ?? 0) > previousRunStartedAt,
  );
}

function nonEmpty<T>(items: T[]): T[] | undefined {
  return items.length > 0 ? items : undefined;
}

export function runChatPrompt(p: {
  task: Pick<Doc<"sessions">, "title" | "description">;
  mode: TaskRunMode;
  isFirstRun: boolean;
  note: string | undefined;
}): string {
  if (p.mode === "resolve_conflicts") return "Resolve merge conflicts";
  if (p.note !== undefined) return p.note;
  if (p.isFirstRun) {
    return p.task.description
      ? `${p.task.title}\n\n${p.task.description}`
      : p.task.title;
  }
  return "Run again";
}

export async function startTaskRunTurn(
  ctx: MutationCtx,
  session: WorkSession,
  p: {
    mode?: TaskRunMode;
    userId: Id<"users"> | undefined;
    note?: string;
    displayContent?: string;
    settings?: TurnSettings;
    attachmentStorageIds?: Id<"_storage">[];
    sentViaOrchestrator?: boolean;
    coordinatorLink?: CoordinatorLink;
  },
): Promise<void> {
  refuseControlChat(session);
  if (await hasActiveTaskRun(ctx.db, session)) {
    throw new Error("Task already has an active execution");
  }
  const repo = await ctx.db.get(session.repoId);
  if (!repo) throw new Error("Repository not found");
  const mode = p.mode ?? "implementation";
  const previousRunStartedAt = await taskLastRunStartedAt(ctx.db, session._id);
  let chat = await ensureMainChat(ctx, session);
  const project =
    session.projectId !== undefined ? await ctx.db.get(session.projectId) : null;
  if (project && (await takesEvaSettings(ctx.db, session))) {
    const eva = await evaChatSettings(ctx.db, project);
    if (eva?.lastModel !== undefined) {
      await ctx.db.patch(chat._id, {
        lastModel: eva.lastModel,
        providerAccountId: eva.providerAccountId,
      });
      chat = (await ctx.db.get(chat._id)) ?? chat;
    }
  }
  const prompt = await buildTaskRunPrompt(ctx, { session, repo, mode });
  const note = p.note?.trim() || undefined;
  const isFirstRun = previousRunStartedAt === undefined;
  const now = Date.now();
  await setTaskLastRunStartedAt(ctx, session._id, session.repoId, now);
  await patchTaskState(ctx, session._id, {
    workStatus: "in_progress",
    updatedAt: now,
  });
  await syncOwnedSessionWithTaskStatus(ctx, session, session.workStatus, "in_progress");
  await reconcileTaskCloseTimes(ctx, session._id);
  const current = (await ctx.db.get(session._id)) ?? session;
  await queueTaskRunMessage(ctx, {
    context: { session: current, chat },
    userId: p.userId ?? session.createdBy ?? session.userId,
    content: note ? `${prompt}\n\n${note}` : prompt,
    displayContent:
      p.displayContent ??
      runChatPrompt({ task: session, mode, isFirstRun, note }),
    taskRun: { mode },
    settings: p.settings,
    attachmentStorageIds: nonEmpty([
      ...(await attachmentsAddedSince(ctx, session, previousRunStartedAt)),
      ...(p.attachmentStorageIds ?? []),
    ]),
    sentViaOrchestrator: p.sentViaOrchestrator,
    coordinatorLink: p.coordinatorLink,
  });
}

export async function autoStartTaskRun(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  userId: Id<"users">,
): Promise<void> {
  const session = await loadWorkSession(ctx.db, sessionId);
  if (!session) throw new Error("Session not found");
  if (await hasActiveTaskRun(ctx.db, session)) return;
  await startTaskRunTurn(ctx, session, { userId });
}

export async function stopTaskRun(
  ctx: MutationCtx,
  session: WorkSession,
): Promise<void> {
  const chat = await findMainChat(ctx.db, session._id);
  const queued = chat
    ? (
        await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("queuedMessages")
            .withIndex("by_parent_and_order", (q) =>
              q.eq("parentId", chat._id),
            )
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        )
      ).filter((row) => row.taskRun !== undefined)
    : [];
  const ask = await findOpenAsk(ctx.db, session._id);
  if (queued.length === 0 && ask === null) return;
  for (const row of queued) await ctx.db.delete(row._id);
  if (ask) await closeTaskReports(ctx, session._id);
  if (session.workStatus === "in_progress") {
    await patchTaskState(ctx, session, { workStatus: "todo", updatedAt: Date.now() });
  }
  if (session.projectId !== undefined) {
    await ctx.scheduler.runAfter(0, internal.buildWorkflow.scheduleReadyTasks, {
      projectId: session.projectId,
    });
  }
}
