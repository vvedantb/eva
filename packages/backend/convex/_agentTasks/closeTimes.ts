import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseWriter, MutationCtx } from "../_generated/server";
import { syncSessionReview } from "../_sessions/review";
import { syncBoardMembership } from "./boardTags";
import { sourceSessionMoved } from "../_chatSource/projectSessions";

type CloseState = Pick<
  Doc<"sessions">,
  "workStatus" | "prState" | "deletedAt" | "shippedAt" | "closedAt"
>;

export function taskShipped(session: Pick<Doc<"sessions">, "prState">): boolean {
  return session.prState === "merged";
}

export function taskClosed(session: Pick<Doc<"sessions">, "workStatus" | "prState" | "deletedAt">): boolean {
  return (
    taskShipped(session) ||
    session.workStatus === "done" ||
    session.deletedAt !== undefined
  );
}

export function taskCloseTimesPatch(
  session: CloseState,
  now: number,
): Pick<Doc<"sessions">, "shippedAt" | "closedAt"> | null {
  const shipped = taskShipped(session);
  const closed = taskClosed(session);
  const shippedAt = shipped ? (session.shippedAt ?? now) : undefined;
  const closedAt = closed ? (session.closedAt ?? shippedAt ?? now) : undefined;
  return shippedAt === session.shippedAt && closedAt === session.closedAt
    ? null
    : { shippedAt, closedAt };
}

/** Brings what follows from a session's status in step with it: its ship and close times, its open asks, and its place on the Board, which always shows Done work. */
export async function reconcileTaskCloseTimes(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (session?.workStatus === undefined) return;
  const patch = taskCloseTimesPatch(session, Date.now());
  if (patch) await ctx.db.patch(sessionId, patch);
  if (session.workStatus === "done" && session.personal) {
    await patchTaskState(ctx, sessionId, { personal: undefined });
  }
  await syncSessionReview(ctx, sessionId);
}

function doneProject(session: Pick<Doc<"sessions">, "workStatus" | "deletedAt" | "projectId">) {
  return session.workStatus === "done" && session.deletedAt === undefined ? session.projectId : undefined;
}

/** Keep one small row for the in-progress work shown in project lists. */
export async function projectActivityFor(
  db: DatabaseWriter,
  session: Doc<"sessions">,
  previous?: Doc<"sessions">,
) {
  const { _id: sessionId, projectId, projectActivityId, numId, prState, review } = session;
  if (!projectId || session.workStatus !== "in_progress" || session.deletedAt !== undefined || session.controlsComputer) {
    if (projectActivityId) await db.delete(projectActivityId);
    return undefined;
  }
  const row = { sessionId, projectId, numId, prState, review };
  if (!projectActivityId) return db.insert("projectTaskActivity", row);
  if (
    previous?.projectId !== projectId ||
    previous.numId !== numId ||
    previous.prState !== prState ||
    previous.review !== review
  ) {
    await db.patch(projectActivityId, row);
  }
  return projectActivityId;
}

/**
 * Keep project totals and board tags in sync. Pass an id if earlier writes may
 * have changed the task in this mutation.
 */
export async function patchTaskState(
  ctx: MutationCtx,
  current: Id<"sessions"> | Doc<"sessions">,
  patch: Partial<Doc<"sessions">>,
): Promise<void> {
  const session = typeof current === "string" ? await ctx.db.get(current) : current;
  if (!session) throw new Error("Session not found");
  const next = { ...session, ...patch };
  const before = doneProject(session);
  const after = doneProject(next);
  const projectActivityId = await projectActivityFor(ctx.db, next, session);
  await ctx.db.patch(session._id, { ...patch, projectActivityId });
  await Promise.all([syncBoardMembership(ctx.db, session, next), sourceSessionMoved(ctx.db, session, next)]);
  if (before === after) return;
  await Promise.all([before, after].map(async projectId => {
    if (!projectId) return;
    const project = await ctx.db.get(projectId);
    if (project?.doneTaskCount === undefined) return;
    const count = project.doneTaskCount + (projectId === before ? -1 : 1);
    await ctx.db.patch(projectId, { doneTaskCount: count < 0 ? undefined : count });
  }));
}
