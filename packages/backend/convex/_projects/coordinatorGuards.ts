import { ConvexError } from "convex/values";
import type { DatabaseReader } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { taskRunPending } from "../functions";
import { chatTurnOrQueuePending } from "../_agentTasks/settle";
import { listOwnerPullRequests } from "../_pullRequests/store";
import type { WorkSession } from "../_sessions/record";
import {
  openChatEntityIdsFor,
  sessionIsExecuting,
} from "../_chat/turnProjection";

function assertInProject(
  session: WorkSession,
  projectId: Id<"projects">,
): void {
  if (session.deletedAt !== undefined || session.projectId !== projectId) {
    throw new ConvexError("That session is not part of this project.");
  }
}

/** Refuses unless the session is in this coordinator's project and has not started. */
export async function assertCoordinatorMayEdit(
  db: DatabaseReader,
  projectId: Id<"projects">,
  session: WorkSession,
): Promise<void> {
  assertInProject(session, projectId);
  const started =
    (session.workStatus !== "todo" && session.workStatus !== "draft") ||
    (await taskRunPending(db, session));
  if (started) {
    throw new ConvexError(
      "That session has started. The coordinator can change only sessions that have not started; message it with send_chat_message instead.",
    );
  }
}

/** Refuses unless the session is in this coordinator's project, idle, and without an open PR. */
export async function assertCoordinatorMayDelete(
  db: DatabaseReader,
  projectId: Id<"projects">,
  session: WorkSession,
): Promise<void> {
  assertInProject(session, projectId);
  const running =
    sessionIsExecuting(
      session,
      await openChatEntityIdsFor(db, session._id),
    ) ||
    (await taskRunPending(db, session)) ||
    (await chatTurnOrQueuePending(db, session._id));
  if (running) {
    throw new ConvexError(
      "That session is running or has a run or message waiting. Wait for it to finish, or stop it, then delete it.",
    );
  }
  const openPr = (
    await listOwnerPullRequests(db, { kind: "session", sessionId: session._id })
  ).find((pr) => pr.state === "draft" || pr.state === "open");
  if (openPr) {
    throw new ConvexError(
      `That session holds open PR #${openPr.prNumber}. Merge or close the PR first, then delete the session.`,
    );
  }
}
