import type { Doc } from "@eva/backend";

type TaskStatus = Doc<"agentTasks">["status"];
type PrState = NonNullable<Doc<"agentTasks">["prState"]>;

export interface TaskStageFacts {
  status: TaskStatus;
  prState?: PrState;
}

export interface ProjectTaskFacts extends TaskStageFacts {
  id: string;
  taskNumber?: number;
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
  | "todo"
  | "cancelled";

export type ProjectStage = "done" | "in_progress" | "todo";

export type NeedsYouReason =
  | "usage_limit"
  | "failed"
  | "stopped"
  | "pr_closed"
  | "review"
  | "question";

export function projectTaskStage(task: TaskStageFacts): ProjectTaskStage {
  switch (task.status) {
    case "done":
      return task.prState === undefined || task.prState === "merged"
        ? "launched"
        : "in_review";
    case "code_review":
    case "business_review":
      return "in_review";
    case "in_progress":
      return "in_progress";
    case "cancelled":
      return "cancelled";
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
  if (stage === "launched" || stage === "cancelled") return undefined;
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
  return task.status !== "cancelled" && task.openAsk === "coordinator";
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
  if (stage === "launched" || stage === "cancelled") return "archived";
  if (projectTaskNeedsYou(task) !== undefined) return "blocked";
  if (stage === "in_review") return task.runPending ? "working" : "idle";
  return stage === "in_progress" ? "working" : "idle";
}

export type ProjectTone = "todo" | "in_progress" | "done" | "cancelled" | "warning";

export const PROJECT_STAGE_TONE: Record<ProjectStage, ProjectTone> = {
  todo: "todo",
  in_progress: "in_progress",
  done: "done",
};

export const PROJECT_TASK_DISPLAY_STATUS_TONE: Record<ProjectTaskDisplayStatus, ProjectTone> = {
  working: "in_progress",
  blocked: "warning",
  idle: "todo",
  archived: "cancelled",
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

export function projectStage(
  tasks: readonly TaskStageFacts[],
  completedAt: number | undefined,
): ProjectStage {
  if (completedAt !== undefined) return "done";
  return tasks.every((task) => projectTaskStage(task) === "todo")
    ? "todo"
    : "in_progress";
}

export function projectStatus(
  tasks: readonly ProjectTaskFacts[],
  completedAt: number | undefined,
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
  return { stage: projectStage(tasks, completedAt), counts, needsYou };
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
    .sort((a, b) => (a.taskNumber ?? 0) - (b.taskNumber ?? 0));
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
