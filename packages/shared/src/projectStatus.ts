import type { Doc } from "@eva/backend";
import { isLivePrState } from "./prState";
import type { BoardColumn, TaskStatus } from "./taskMeta";

type PrState = NonNullable<Doc<"sessions">["prState"]>;

export interface TaskStageFacts {
  status: TaskStatus;
  prState?: PrState;
  waitsOnPerson?: boolean;
}

export interface ProjectTaskFacts extends TaskStageFacts {
  id: string;
  numId?: number;
  approved: boolean;
  withCoordinator?: boolean;
  halted?: "failed" | "cancelled";
  usageLimited: boolean;
  runPending: boolean;
  turnOpen: boolean;
  scheduled?: boolean;
  coordinatorRetries?: number;
  openAsk?: "coordinator" | "person";
  opus: boolean;
}

export const DEFAULT_MAX_OPUS_TASKS = 2;

export const MAX_OPUS_TASK_CHOICES = [1, 2, 3, 4, 5] as const;

export function maxOpusTasksLabel(maxOpusTasks: number): string {
  return `At most ${maxOpusTasks} Opus task${maxOpusTasks === 1 ? "" : "s"} at once`;
}

export type ProjectTaskStage =
  | "launched"
  | "in_review"
  | "in_progress"
  | "todo";

/** A project has the same statuses as a session on the Board. */
export type ProjectStage = BoardColumn;

/** What the project itself adds to its stage, next to its sessions. */
export interface ProjectOwnFacts {
  completedAt?: number;
  waitsOnPerson?: boolean;
}

export type NeedsYouReason =
  | "usage_limit"
  | "failed"
  | "stopped"
  | "pr_closed"
  | "review"
  | "question";

/** In review: started work with a live PR, or a mentioned person who owes a reply. */
export function projectTaskStage(task: TaskStageFacts): ProjectTaskStage {
  switch (task.status) {
    case "done":
      return "launched";
    case "in_progress":
      return isLivePrState(task.prState) || task.waitsOnPerson === true
        ? "in_review"
        : "in_progress";
    case "todo":
    case "draft":
      return "todo";
  }
}

export const MAX_COORDINATOR_RETRIES = 1;

export function projectTaskNeedsYou(
  task: ProjectTaskFacts,
): NeedsYouReason | undefined {
  const stage = projectTaskStage(task);
  if (stage === "launched") return undefined;
  if (task.usageLimited) return "usage_limit";
  if (task.openAsk === "person") return "question";
  if (task.halted === "failed") {
    return (task.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES
      ? "failed"
      : undefined;
  }
  if (task.halted === "cancelled") return "stopped";
  if (task.prState === "closed") return "pr_closed";
  if (task.status === "todo" || task.status === "draft") return undefined;
  return projectTaskStage(task) === "in_review" &&
    task.prState === "open" &&
    !task.runPending
    ? "review"
    : undefined;
}

export function projectTaskWaitsForCoordinator(task: ProjectTaskFacts): boolean {
  return task.openAsk === "coordinator";
}

export type ProjectTaskDisplayStatus =
  | "working"
  | "blocked"
  | "idle"
  | "archived";

export function projectTaskDisplayStatus(
  task: ProjectTaskFacts,
): ProjectTaskDisplayStatus {
  const stage = projectTaskStage(task);
  if (stage === "launched") return "archived";
  if (projectTaskNeedsYou(task) !== undefined) return "blocked";
  if (stage === "todo") return "idle";
  return task.runPending || task.turnOpen || task.openAsk === "coordinator" ? "working" : "idle";
}

export type ProjectTone = "todo" | "in_progress" | "in_review" | "done" | "archived" | "warning";

export const PROJECT_STAGE_TONE: Record<ProjectStage, ProjectTone> = {
  todo: "todo",
  in_progress: "in_progress",
  in_review: "in_review",
  done: "done",
};

export const PROJECT_TASK_DISPLAY_STATUS_TONE: Record<ProjectTaskDisplayStatus, ProjectTone> = {
  working: "in_progress",
  blocked: "warning",
  idle: "todo",
  archived: "archived",
};

export interface ProjectStatus {
  stage: ProjectStage;
  counts: Record<ProjectTaskDisplayStatus, number>;
  needsYou: Array<{ id: string; reason: NeedsYouReason }>;
}

export function projectTaskRunning(task: Pick<ProjectTaskFacts, "turnOpen">): boolean {
  return task.turnOpen;
}

export function projectRunning(coordinatorTurnOpen: boolean): boolean {
  return coordinatorTurnOpen;
}

/** Done once a person marks it; else In Review while a mentioned person owes a reply in its chat or in an open session. */
export function projectStage(
  tasks: readonly TaskStageFacts[],
  project: ProjectOwnFacts,
): ProjectStage {
  if (project.completedAt !== undefined) return "done";
  const waits =
    project.waitsOnPerson === true ||
    tasks.some((task) => task.waitsOnPerson === true && task.status !== "done");
  if (waits) return "in_review";
  return tasks.every((task) => projectTaskStage(task) === "todo")
    ? "todo"
    : "in_progress";
}

export function projectStatus(
  tasks: readonly ProjectTaskFacts[],
  project: ProjectOwnFacts,
): ProjectStatus {
  const counts: Record<ProjectTaskDisplayStatus, number> = {
    working: 0,
    blocked: 0,
    idle: 0,
    archived: 0,
  };
  const needsYou: ProjectStatus["needsYou"] = [];
  for (const task of tasks) {
    counts[projectTaskDisplayStatus(task)] += 1;
    const reason = projectTaskNeedsYou(task);
    if (reason !== undefined) needsYou.push({ id: task.id, reason });
  }
  return { stage: projectStage(tasks, project), counts, needsYou };
}

export function tasksToStart(
  tasks: readonly ProjectTaskFacts[],
  maxOpusTasks: number,
): string[] {
  if (tasks.some((task) => task.usageLimited)) return [];
  const ready = tasks
    .filter(
      (task) =>
        task.status === "todo" &&
        task.approved &&
        task.withCoordinator !== true &&
        task.halted === undefined &&
        !task.runPending &&
        task.scheduled !== true,
    )
    .sort((a, b) => (a.numId ?? 0) - (b.numId ?? 0));
  let opusSlots =
    maxOpusTasks -
    tasks.filter((task) => task.opus && task.runPending).length;
  const start: string[] = [];
  for (const task of ready) {
    if (task.opus) {
      if (opusSlots <= 0) continue;
      opusSlots -= 1;
    }
    start.push(task.id);
  }
  return start;
}
