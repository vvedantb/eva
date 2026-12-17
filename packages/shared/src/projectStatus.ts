import type { Doc } from "@eva/backend";

type TaskStatus = Doc<"agentTasks">["status"];
type PrState = NonNullable<Doc<"agentTasks">["prState"]>;

/** What the stage rule reads of a task. */
export interface TaskStageFacts {
  status: TaskStatus;
  prState?: PrState;
}

/**
 * One child task, as the status and scheduling rules read it. `runPending`:
 * a run is open or queued, so the task holds its parallel slot. `turnOpen`:
 * its agent has a turn in flight now (`projectTaskRunning`). `opus`: its next
 * or current run is on an Opus model, so it holds or needs an Opus slot.
 */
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

/** How many Opus child tasks a project runs at once when it sets no cap. */
export const DEFAULT_MAX_OPUS_TASKS = 2;

/** The Opus caps a person picks from in the project's fields. */
export const MAX_OPUS_TASK_CHOICES = [1, 2, 3, 4, 5] as const;

/** "At most 2 Opus tasks at once": the cap as the fields and the coordinator read it. */
export function maxOpusTasksLabel(maxOpusTasks: number): string {
  return `At most ${maxOpusTasks} Opus task${maxOpusTasks === 1 ? "" : "s"} at once`;
}

/** Where a task stands for the people who read the project. */
export type ProjectTaskStage =
  | "launched"
  | "in_review"
  | "in_progress"
  | "todo"
  | "cancelled";

/** Where the project as a whole stands. */
export type ProjectStage = "done" | "in_progress" | "todo";

/** Why a task waits for a person. */
export type NeedsYouReason =
  | "usage_limit"
  | "failed"
  | "stopped"
  | "pr_closed"
  | "review"
  | "question";

/**
 * A task's stage. `done` is launched only once its PR merged (or when it has
 * no PR); a done task with a PR still open or closed is in review.
 */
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

/**
 * The coordinator may restart a failed task this many times (decision 17).
 * After that a failure waits for a person.
 */
export const MAX_COORDINATOR_RETRIES = 1;

/**
 * Why the task waits for a person, or undefined when it does not. A first
 * failure is the coordinator's to handle (it may retry once); only a failure
 * after that retry needs a person. An open ask needs a person only once the
 * coordinator passed on it. An open PR needs review only once the task's
 * agent stopped (`runPending` false): while it runs it may still fix or merge.
 * A launched or cancelled task is archived, so it waits for nobody: a stale
 * stop, usage limit or question on it would count with no row to show it.
 */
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

/**
 * True while the task waits for its coordinator: it asked a question and
 * stopped its turn. It stays `in_progress` and keeps its parallel slot.
 */
export function projectTaskWaitsForCoordinator(task: ProjectTaskFacts): boolean {
  return task.status !== "cancelled" && task.openAsk === "coordinator";
}

/**
 * How a project's child task shows in its task list, by who must act: the
 * agent or the coordinator (`working`), a person (`blocked`, shown as "Needs
 * you"), nobody yet (`idle`: waiting for a free slot or with the
 * coordinator), or no one any more (`archived`).
 * The project itself keeps its stages (`projectStatus`), and counts its
 * tasks by these statuses.
 */
export type ProjectTaskDisplayStatus =
  | "working"
  | "blocked"
  | "idle"
  | "archived";

/**
 * A child task's display status. Archived: launched or cancelled. Blocked
 * (shown as "Needs you"): exactly when `projectTaskNeedsYou` gives a reason,
 * so the group and the row's line always agree. Working: in progress, or in
 * review with its agent running, including a task that waits for its
 * coordinator (an open ask to Eva, or a first failure Eva may retry), as that
 * is Eva's work, not yours. Idle: a todo task nothing holds back, one handed
 * to the coordinator that it has not placed yet, or one in review with its
 * agent stopped and no open PR (a draft, a merged PR, or none): Eva acts
 * next, not a person.
 */
export function projectTaskDisplayStatus(
  task: ProjectTaskFacts,
): ProjectTaskDisplayStatus {
  const stage = projectTaskStage(task);
  if (stage === "launched" || stage === "cancelled") return "archived";
  if (projectTaskNeedsYou(task) !== undefined) return "blocked";
  if (stage === "in_review") return task.runPending ? "working" : "idle";
  return stage === "in_progress" ? "working" : "idle";
}

/**
 * The look a project stage or a child task's display status takes, on the web
 * and the phone. Data only, as `notificationAppearance`: each app maps a tone
 * to its own icon and colours. Todo, in_progress, done and cancelled are the
 * quick-task status looks; warning is "Needs you".
 */
export type ProjectTone = "todo" | "in_progress" | "done" | "cancelled" | "warning";

/** A stage's tone: each stage looks as the quick-task status of its name. */
export const PROJECT_STAGE_TONE: Record<ProjectStage, ProjectTone> = {
  todo: "todo",
  in_progress: "in_progress",
  done: "done",
};

/** Working looks as In Progress, Needs you as the warning, Idle as To Do, Archived as Cancelled. */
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

/**
 * Whether a project task's row or tab shows the working mark: only while its
 * agent has a turn in flight. Not its display status (a task sits In
 * Progress with nothing running) and not `runPending` (a queued run has not
 * started).
 */
export function projectTaskRunning(task: Pick<ProjectTaskFacts, "turnOpen">): boolean {
  return task.turnOpen;
}

/**
 * Whether a project's row on the projects list shows the working mark: only
 * while its coordinator (Eva) has a turn in flight. Child task runs do not
 * light it (each task tab shows its own, `projectTaskRunning`), nor does the
 * coordinator's sandbox starting or stopping.
 */
export function projectRunning(coordinatorTurnOpen: boolean): boolean {
  return coordinatorTurnOpen;
}

/**
 * The project's stage. Done only when a person marked it Done (`completedAt`):
 * finished tasks alone never make it Done, so open follow-ups stay visible.
 * To Do: no task has started (every task is still todo, or there are none).
 * In Progress: anything else.
 */
export function projectStage(
  tasks: readonly TaskStageFacts[],
  completedAt: number | undefined,
): ProjectStage {
  if (completedAt !== undefined) return "done";
  return tasks.every((task) => projectTaskStage(task) === "todo")
    ? "todo"
    : "in_progress";
}

/**
 * The project's stage (`projectStage`), its task counts by display status,
 * and the tasks that wait for a person.
 */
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

/**
 * The tasks the scheduler starts now, in `taskNumber` order: every approved
 * `todo` task with no run pending or schedule and not halted, except the ones
 * handed to the coordinator (it starts those itself). Nothing starts while
 * the project's account is at its usage limit. An Opus task starts only while
 * fewer than `maxOpusTasks` Opus runs are pending; it waits for a free Opus
 * slot (the scheduler runs again when a run ends) while later non-Opus tasks
 * start.
 */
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
