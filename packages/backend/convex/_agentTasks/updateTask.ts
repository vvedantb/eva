import { v, type ObjectType } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { priorityValidator } from "../validators";
import { logTaskEvent } from "./taskEvents";
import { schedulePrTitleSync } from "../_github/prTitleSync";
import { findPrimaryPullRequest } from "../_pullRequests/store";
import type { WorkSession } from "../_sessions/record";
import { normalizeTaskTags } from "./helpers";

export const updateTaskArgs = {
  id: v.id("sessions"),
  title: v.optional(v.string()),
  description: v.optional(v.string()),
  repoId: v.optional(v.id("githubRepos")),
  projectId: v.optional(v.union(v.id("projects"), v.null())),
  tags: v.optional(v.array(v.string())),
  baseBranch: v.optional(v.string()),
  priority: v.optional(v.union(priorityValidator, v.null())),
  coordinator: v.optional(
    v.object({
      projectId: v.id("projects"),
      phaseLabel: v.optional(v.string()),
    }),
  ),
};

type UpdateTaskArgs = ObjectType<typeof updateTaskArgs>;
type AuthMutationCtx = MutationCtx & { userId: Id<"users"> };
type TaskUpdates = Partial<Doc<"sessions">>;

/** The record fields an edit sets on its own; repo and project moves are separate steps. */
export function buildTaskUpdates(args: UpdateTaskArgs): TaskUpdates {
  const updates: TaskUpdates = { updatedAt: Date.now() };
  if (args.title !== undefined) updates.title = args.title;
  if (args.description !== undefined) updates.description = args.description;
  if (args.tags !== undefined) updates.tags = normalizeTaskTags(args.tags);
  if (args.baseBranch !== undefined) updates.baseBranch = args.baseBranch;
  if (args.priority !== undefined)
    updates.priority = args.priority ?? undefined;
  if (args.coordinator?.phaseLabel !== undefined)
    updates.phaseLabel = args.coordinator.phaseLabel.trim() || undefined;
  return updates;
}

export async function logTaskUpdateActivity(
  ctx: AuthMutationCtx,
  session: WorkSession,
  args: UpdateTaskArgs,
): Promise<void> {
  await logTitleChange(ctx, session, args);
  await logDetailChanges(ctx, session, args);
  await logTagsBranchChanges(ctx, session, args);
}

async function logTitleChange(
  ctx: AuthMutationCtx,
  session: WorkSession,
  args: UpdateTaskArgs,
): Promise<void> {
  if (args.title === undefined || args.title === session.title) return;
  await logTaskEvent(
    ctx,
    args.id,
    { kind: "person", userId: ctx.userId },
    { field: "title", oldValue: session.title, newValue: args.title },
  );
  const primaryPr = await findPrimaryPullRequest(ctx.db, {
    kind: "session",
    sessionId: args.id,
  });
  if (primaryPr) {
    await schedulePrTitleSync(ctx, {
      repoId: primaryPr.repoId,
      prUrl: primaryPr.prUrl,
    });
  }
}

async function logDetailChanges(
  ctx: AuthMutationCtx,
  session: WorkSession,
  args: UpdateTaskArgs,
): Promise<void> {
  if (
    args.description !== undefined &&
    args.description !== session.description
  ) {
    await logTaskEvent(
      ctx,
      args.id,
      { kind: "person", userId: ctx.userId },
      { field: "description", oldValue: session.description ?? undefined, newValue: args.description },
    );
  }
  if (
    args.projectId !== undefined &&
    (args.projectId ?? undefined) !== session.projectId
  ) {
    await logTaskEvent(
      ctx,
      args.id,
      { kind: "person", userId: ctx.userId },
      { field: "project", oldValue: session.projectId, newValue: args.projectId ?? undefined },
    );
  }
  if (
    args.priority !== undefined &&
    (args.priority ?? undefined) !== session.priority
  ) {
    await logTaskEvent(
      ctx,
      args.id,
      { kind: "person", userId: ctx.userId },
      { field: "priority", oldValue: session.priority, newValue: args.priority ?? undefined },
    );
  }
}

async function logTagsBranchChanges(
  ctx: AuthMutationCtx,
  session: WorkSession,
  args: UpdateTaskArgs,
): Promise<void> {
  if (args.tags !== undefined) {
    const oldTags = (session.tags ?? []).join(", ");
    const normalized = normalizeTaskTags(args.tags) ?? [];
    const newTags = normalized.join(", ");
    if (oldTags !== newTags) {
      await logTaskEvent(
        ctx,
        args.id,
        { kind: "person", userId: ctx.userId },
        { field: "tags", oldValue: oldTags || undefined, newValue: newTags || undefined },
      );
    }
  }
  if (args.baseBranch !== undefined && args.baseBranch !== session.baseBranch) {
    await logTaskEvent(
      ctx,
      args.id,
      { kind: "person", userId: ctx.userId },
      { field: "baseBranch", oldValue: session.baseBranch, newValue: args.baseBranch },
    );
  }
}
