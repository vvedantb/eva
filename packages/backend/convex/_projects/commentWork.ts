import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { PreviewCommentWork } from "@eva/shared/previewComments";
import { resolveProjectBranchName } from "../_git/branchNames";
import { hasOpenReplyTurn } from "../_agentTasks/taskRunStatus";
import { listOwnerPullRequests } from "../_pullRequests/store";
import { isLivePrState } from "@eva/shared";
import { findMainChat } from "../_sessionChats/helpers";
import { LIST_LIMIT } from "../_shared/readLimits";

type CommentTask = Doc<"previewCommentTasks">;
type Stage = NonNullable<CommentTask["stage"]>;

async function hasWaitingBrief(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<boolean> {
  const chat = await findMainChat(db, sessionId);
  if (!chat) return false;
  const queued = await db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", chat._id))
    .take(LIST_LIMIT);
  return queued.some((row) => row.coordinatorLink?.direction === "to_task");
}

/** The stage of work the coordinator just sent to a session. */
export async function sentWorkStage(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<Stage> {
  const building =
    (await hasOpenReplyTurn(db, sessionId)) && !(await hasWaitingBrief(db, sessionId));
  return { kind: building ? "building" : "queued" };
}

async function moveSessionLinks(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  from: Stage["kind"],
  to: Stage,
): Promise<void> {
  const links = await ctx.db
    .query("previewCommentTasks")
    .withIndex("by_session_and_comment", (q) => q.eq("sessionId", sessionId))
    .take(LIST_LIMIT);
  await Promise.all(
    links
      .filter((link) => link.stage?.kind === from)
      .map((link) => ctx.db.patch(link._id, { stage: to })),
  );
}

/** A task run opened: the queued comments build, unless a brief still waits. */
export async function onCommentWorkStarted(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  if (await hasWaitingBrief(ctx.db, sessionId)) return;
  await moveSessionLinks(ctx, sessionId, "queued", { kind: "building" });
}

/**
 * A session's PR merged. Its comments move on once no other PR of the session
 * is live. A merge into the project branch then waits for the project preview,
 * unless the preview already runs that commit.
 */
export async function onCommentWorkMerged(
  ctx: MutationCtx,
  params: {
    sessionId: Id<"sessions">;
    projectId: Id<"projects">;
    baseBranch: string | undefined;
    mergeCommit: string | undefined;
  },
): Promise<void> {
  const { sessionId, projectId } = params;
  const [prs, project] = await Promise.all([
    listOwnerPullRequests(ctx.db, { kind: "session", sessionId }),
    ctx.db.get(projectId),
  ]);
  if (!project || prs.some((pr) => isLivePrState(pr.state))) return;
  const { preview } = project;
  const inPreview =
    preview?.kind === "ready" && preview.commit === params.mergeCommit;
  const toProjectBranch =
    params.baseBranch === resolveProjectBranchName(projectId, project);
  await moveSessionLinks(
    ctx,
    sessionId,
    "building",
    inPreview
      ? { kind: "in_preview" }
      : {
          kind: "merged",
          ...(toProjectBranch
            ? {
                awaitingPreviewOf: projectId,
                mergeCommit: params.mergeCommit,
                previewAttemptAtMerge: preview?.attempt ?? 0,
              }
            : {}),
        },
  );
}

/**
 * A preview sync is ready. It holds a merge when it was requested after that
 * merge, or when it runs the merge commit itself; an older sync does not.
 */
export async function onProjectPreviewReady(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  ready: { attempt: number; commit: string },
): Promise<void> {
  const links = await ctx.db
    .query("previewCommentTasks")
    .withIndex("by_awaited_preview", (q) =>
      q.eq("stage.awaitingPreviewOf", projectId),
    )
    .take(LIST_LIMIT);
  await Promise.all(
    links
      .filter(
        ({ stage }) =>
          stage?.kind === "merged" &&
          (stage.mergeCommit === ready.commit ||
            ready.attempt > (stage.previewAttemptAtMerge ?? 0)),
      )
      .map((link) => ctx.db.patch(link._id, { stage: { kind: "in_preview" } })),
  );
}

async function linkWork(
  db: DatabaseReader,
  link: CommentTask,
): Promise<PreviewCommentWork | null> {
  if (link.stage === undefined) return null;
  if (link.stage.kind !== "building") return link.stage.kind;
  if (await hasOpenReplyTurn(db, link.sessionId)) return "building";
  const session = await db.get(link.sessionId);
  return session?.prState !== undefined && isLivePrState(session.prState)
    ? "in_review"
    : null;
}

const WORK_ORDER: readonly PreviewCommentWork[] = [
  "queued",
  "building",
  "in_review",
  "merged",
  "in_preview",
];

/** How far a comment's work is: its least advanced session. Null: no work, or it stopped. */
export async function commentWork(
  db: DatabaseReader,
  commentId: Id<"messages">,
): Promise<PreviewCommentWork | null> {
  const links = await db
    .query("previewCommentTasks")
    .withIndex("by_comment", (q) => q.eq("commentId", commentId))
    .take(LIST_LIMIT);
  const stages = await Promise.all(links.map((link) => linkWork(db, link)));
  return WORK_ORDER.find((stage) => stages.includes(stage)) ?? null;
}
