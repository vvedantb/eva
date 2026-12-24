import { applyQuickTaskFilters, type FilterableQuickTask, type QuickTaskListFilters } from "./quickTaskFilters";
import { projectActivityAt, projectListStage, type ProjectListStatus } from "./projectView";
import { boardColumn, groupByReviewer, statusForColumn, type BoardColumn, type PickableTaskStatus, type Priority, type ReviewGroup, type TaskStatus, type WorkReview } from "./taskMeta";

interface BoardProjectRow {
  project: {
    _id: string;
    _creationTime: number;
    title: string;
    description?: string;
    rawInput: string;
    userId: string;
    tags?: string[];
    priority?: Priority;
    completedAt?: number;
    offBoard?: true;
    updatedAt?: number;
    lastPersonMessageAt?: number;
    lastTurnFinishedAt?: number;
  };
  status: Pick<ProjectListStatus, "stage" | "review"> | undefined;
}

interface BoardSession {
  _id: string;
  title: string;
  workStatus: TaskStatus;
  review?: WorkReview;
}

/** One card on the Board: a project, or a session that is in no project. */
export type BoardCard<S extends BoardSession, P extends BoardProjectRow> = {
  _id: string;
  title: string;
  column: BoardColumn;
  review?: WorkReview;
} & ({ kind: "project"; row: P } | { kind: "session"; session: S });

function projectAsWork({ project, status }: BoardProjectRow): FilterableQuickTask {
  const stage = projectListStage(project, status);
  return {
    title: project.title,
    description: [project.description, project.rawInput].filter(Boolean).join("\n"),
    workStatus: stage === "in_review" ? "in_progress" : stage,
    review: stage === "in_review" ? status?.review : undefined,
    createdBy: project.userId,
    tags: project.tags,
    priority: project.priority,
    _creationTime: project._creationTime,
    updatedAt: projectActivityAt(project),
    lastRunStartedAt: project.lastTurnFinishedAt,
  };
}

/** The projects on the Board that match its filters, in its sort order. Sessions are filtered and paged by the server. */
export function boardProjects<P extends BoardProjectRow>(rows: readonly P[], filters: QuickTaskListFilters, now = Date.now()): P[] {
  if (filters.show === "sessions") return [];
  return applyQuickTaskFilters(
    rows.flatMap((row) => (row.project.offBoard ? [] : [{ ...projectAsWork(row), row }])),
    filters,
    now,
  ).map(({ row }) => row);
}

/** The Board's cards. Projects come first, so they lead every column. */
export function boardCards<S extends BoardSession, P extends BoardProjectRow>(projects: readonly P[], sessions: readonly S[]): BoardCard<S, P>[] {
  return [
    ...projects.map((row): BoardCard<S, P> => {
      const work = projectAsWork(row);
      return { kind: "project", _id: row.project._id, title: row.project.title, column: boardColumn(work), review: work.review, row };
    }),
    ...sessions.map(
      (session): BoardCard<S, P> => ({
        kind: "session",
        _id: session._id,
        title: session.title,
        column: boardColumn(session),
        review: session.review,
        session,
      }),
    ),
  ];
}

/** The In Review cards by the person each waits on, projects first in each group. */
export function boardReviewGroups<C extends { kind: "project" | "session"; column: BoardColumn; review?: WorkReview }>(
  cards: readonly C[],
  viewerId: string | undefined,
): ReviewGroup<C>[] {
  return groupByReviewer(
    cards.filter((card) => card.column === "in_review"),
    viewerId,
  ).map((group) => ({
    ...group,
    rows: [...group.rows.filter((card) => card.kind === "project"), ...group.rows.filter((card) => card.kind === "session")],
  }));
}

type BoardMove =
  | { kind: "none" }
  | { kind: "refused"; reason: string }
  | { kind: "session"; status: PickableTaskStatus }
  | { kind: "project"; completed: boolean };

/**
 * What a drop on `target` does. A session takes the column's status. A
 * project's column follows its sessions, so a drop can only mark it Done or
 * reopen it.
 */
export function boardMove(card: { kind: "project" | "session"; column: BoardColumn }, target: BoardColumn): BoardMove {
  if (target === card.column) return { kind: "none" };
  if (card.kind === "project") {
    if (target === "done") return { kind: "project", completed: true };
    if (card.column === "done") return { kind: "project", completed: false };
    return { kind: "refused", reason: "A project's status follows its sessions. You can only drag it to Done." };
  }
  const status = statusForColumn(target);
  if (status === null) return { kind: "refused", reason: "To send a session for review, @mention someone in its chat." };
  if (card.column === "in_review" && target !== "done") {
    return { kind: "refused", reason: "This session waits for a reply. It moves back when they answer." };
  }
  return { kind: "session", status };
}
