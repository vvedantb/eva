/**
 * A quick task's review: one named reviewer (`assignedTo`), asked by the
 * task's maker (`createdBy`). The review's state lives on `agentTasks.review`.
 * Web, phone and the backend share these rules, so a button shows exactly
 * when its mutation would accept it.
 */

export type TaskReviewState = "requested" | "changes_requested" | "approved";

export type TaskReviewSubject = {
  status: string;
  createdBy: string;
  assignedTo?: string;
  review?: { state: TaskReviewState; at: number };
};

export type TaskReviewActions = {
  requestReview: boolean;
  approve: boolean;
  requestChanges: boolean;
  cancel: boolean;
  reassign: boolean;
};

const REVIEW_STATUSES: ReadonlySet<string> = new Set([
  "code_review",
  "business_review",
]);

const FINISHED_STATUSES: ReadonlySet<string> = new Set([
  "done",
  "cancelled",
  "draft",
]);

/** Asked and not yet answered, or approved and waiting for the merge. */
export function isTaskInReview(task: TaskReviewSubject): boolean {
  return (
    REVIEW_STATUSES.has(task.status) &&
    (task.review?.state === "requested" || task.review?.state === "approved")
  );
}

/** The review actions `viewerId` may take on `task` now. */
export function taskReviewActions(
  task: TaskReviewSubject,
  viewerId: string | undefined,
): TaskReviewActions {
  const isMaker = viewerId !== undefined && viewerId === task.createdBy;
  const isReviewer = viewerId !== undefined && viewerId === task.assignedTo;
  const inReview = isTaskInReview(task);
  const awaitingReviewer = inReview && task.review?.state === "requested";
  return {
    requestReview: isMaker && !inReview && !FINISHED_STATUSES.has(task.status),
    approve: isReviewer && awaitingReviewer,
    requestChanges: isReviewer && awaitingReviewer,
    cancel: isMaker && inReview,
    reassign: (isMaker || isReviewer) && awaitingReviewer,
  };
}

/** The mark beside the status, when the review has news for the maker. */
export function taskReviewMark(task: TaskReviewSubject): string | undefined {
  if (task.review?.state === "approved" && REVIEW_STATUSES.has(task.status)) {
    return "Approved · waiting for merge";
  }
  if (task.review?.state === "changes_requested" && task.status === "in_progress") {
    return "Changes requested";
  }
  return undefined;
}

/**
 * Whom a reviewed task waits on: the reviewer while the review is asked, the
 * maker once changes are requested or it is approved (to merge). Undefined
 * when no review is open.
 */
export function taskReviewWaitsOn(
  task: TaskReviewSubject,
): "reviewer" | "maker" | undefined {
  if (task.review?.state === "requested" && REVIEW_STATUSES.has(task.status)) {
    return task.assignedTo === undefined ? undefined : "reviewer";
  }
  return taskReviewMark(task) === undefined ? undefined : "maker";
}
