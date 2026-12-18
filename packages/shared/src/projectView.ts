import type { Doc } from "@eva/backend";
import dayjs from "./utils/dayjs";
import { listSection, type ListSection } from "./listSections";
import {
  projectSandboxDisplayStatus,
  type SandboxStatus,
} from "./sandboxStatus";
import { prStateLabel, type PrState } from "./prState";
import { repoDisplayLabel } from "./repoTile";
import { prNumberFromGithubUrl } from "./prReview";
import { archiveCopy } from "./archive";
import { routineTriggerText, type RoutineTrigger } from "./projectRoutines";
import {
  APP_SORT_ORDERS,
  sortAppsForSidebar,
  type AppSortOrder,
} from "./sessionList";
import {
  projectStage,
  projectStatus,
  projectTaskDisplayStatus,
  projectTaskNeedsYou,
  projectTaskRunning,
  projectTaskStage,
  projectTaskWaitsForCoordinator,
  type NeedsYouReason,
  type ProjectStage,
  type ProjectStatus,
  type ProjectTaskDisplayStatus,
  type ProjectTaskFacts,
  type ProjectTaskStage,
} from "./projectStatus";

/**
 * The fixed tabs that lead a project page, in this order: the project
 * overview, then the coordinator. The web chat tab row and the phone segments
 * both start with them.
 */
export const PROJECT_FIXED_TAB_LABEL = {
  overview: "Details",
  eva: "Eva",
} as const;

/**
 * The phone project screen's `?tab=` value for Documents, and the `?doc=`
 * param that opens one doc in it. A chat doc card's "Read" sets both.
 */
export const PROJECT_DOCUMENTS_TAB = "documents";
export const PROJECT_DOCUMENT_PARAM = "doc";

/**
 * The numId of the project task a chat link to `taskId` opens: one of `tasks`
 * (the project's tasks, archived ones too) that the reader can open.
 * Undefined for a task of another project, so its link keeps its own page.
 */
export function projectLinkedTaskNumId(
  tasks: ReadonlyArray<{ _id: string; numId?: number; locked?: boolean }>,
  taskId: string,
): number | undefined {
  return tasks.find((row) => row._id === taskId && row.locked !== true)?.numId;
}

/**
 * The project panel's Routines tab (`?tab=` on the phone, the sandbox path on
 * the web): the project's scheduled tasks (Cancel), then its recurring
 * routines (on/off switch, Delete in the ⋯ menu).
 */
export const PROJECT_ROUTINES_TAB = "routines";
export const PROJECT_ROUTINES_TAB_LABEL = "Routines";
export const ROUTINES_EMPTY_LABEL = "No routines";
export const ROUTINE_LAST_RUN_FAILED_LABEL = "Last run failed";

const ROUTINE_TIME_FORMAT = "MMM D, h:mm A";

/** A routine row's start line in local time: "Starts Dec 12, 9:00 AM". */
export function routineStartLabel(scheduledAt: number): string {
  return `Starts ${dayjs(scheduledAt).format(ROUTINE_TIME_FORMAT)}`;
}

/**
 * A recurring routine row's line: when it runs, then its next run in local
 * time for a cron routine that is on: "Weekdays 09:00 · Next Dec 12, 9:00 AM",
 * "When a project PR merges".
 */
export function recurringRoutineLabel(row: {
  trigger: RoutineTrigger;
  nextRunAt?: number;
}): string {
  const when = routineTriggerText(row.trigger);
  return row.nextRunAt === undefined
    ? when
    : `${when} · Next ${dayjs(row.nextRunAt).format(ROUTINE_TIME_FORMAT)}`;
}

/** A routine row's title: "#4 Title", or the title alone without a number. */
export function routineTitle(row: { taskNumber?: number; title: string }): string {
  return row.taskNumber !== undefined ? `#${row.taskNumber} ${row.title}` : row.title;
}

/** Project stages in workflow order: kanban columns and list sections. */
export const PROJECT_STAGES = [
  "todo",
  "in_progress",
  "done",
] as const satisfies readonly ProjectStage[];

/**
 * The stages the Projects List (web sidebar, phone list) hides at first: Done
 * projects stay on the Board, the projects page and the phone Phases filter.
 */
export const PROJECT_LIST_HIDDEN_STAGES = [
  "done",
] as const satisfies readonly ProjectStage[];

/** The stages the web sidebar List shows, in workflow order. */
export const PROJECT_LIST_STAGES = PROJECT_STAGES.filter(
  (stage) => !PROJECT_LIST_HIDDEN_STAGES.some((hidden) => hidden === stage),
);

export const PROJECT_STAGE_LABELS: Record<ProjectStage, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  done: "Done",
};

/**
 * A project's task list groups, in order (`projectTaskStatusSections`), and
 * the order of the task counts and progress bar parts a project shows.
 */
export const PROJECT_TASK_DISPLAY_STATUSES = [
  "blocked",
  "working",
  "idle",
  "archived",
] as const satisfies readonly ProjectTaskDisplayStatus[];

export const PROJECT_TASK_DISPLAY_STATUS_LABELS: Record<
  ProjectTaskDisplayStatus,
  string
> = {
  working: "Working",
  blocked: "Needs you",
  idle: "Idle",
  archived: "Archived",
};

/**
 * Why a task waits for a person, in plain words: a Needs you row's second line
 * (`projectTaskSummaryLine`). Review and question rows add the PR or the
 * question when they know it.
 */
export const NEEDS_YOU_LABELS: Record<NeedsYouReason, string> = {
  usage_limit: "Usage limit",
  failed: "Failed twice",
  stopped: "Run stopped",
  pr_closed: "PR closed",
  review: "Needs you: review",
  question: "Asks you a question",
};

/** A task that asked its coordinator a question and waits for the answer. */
export const WAITING_FOR_COORDINATOR_LABEL = "Waiting for coordinator";

/** A task handed to the coordinator that it has not started or merged yet. */
export const WITH_COORDINATOR_LABEL = "With Eva";

/** The fields of an `agentTasks.listByProject` row the status rules read. */
export interface ProjectTaskRow {
  _id: string;
  taskNumber?: number;
  status: Doc<"agentTasks">["status"];
  prState?: Doc<"agentTasks">["prState"];
  approvedAt?: number;
  handedToCoordinatorAt?: number;
  run?: Doc<"agentTasks">["run"];
  coordinatorRetries?: number;
  locked?: boolean;
  facts?: ProjectTaskFacts;
}

/**
 * One row as the shared rules read it. A row with the server's `facts` uses
 * them as they are. Without them the usage limit and open asks never show
 * here. A locked row counts as approved.
 */
export function projectTaskFactsFromRow(
  row: ProjectTaskRow,
  failed: boolean,
): ProjectTaskFacts {
  if (row.facts !== undefined) return row.facts;
  const scheduled = row.run !== undefined;
  return {
    id: row._id,
    taskNumber: row.taskNumber,
    status: row.status,
    prState: row.prState,
    approved: row.locked === true || row.approvedAt !== undefined,
    withCoordinator:
      row.status === "todo" && row.handedToCoordinatorAt !== undefined,
    halted: failed && !scheduled ? "failed" : undefined,
    usageLimited: false,
    runPending: false,
    turnOpen: false,
    scheduled,
    coordinatorRetries: row.coordinatorRetries,
    opus: false,
  };
}

/** The project's status from its task rows and its Done mark (`projectStatus`). */
export function projectStatusFromRows(
  rows: readonly ProjectTaskRow[],
  failedTaskIds: ReadonlySet<string>,
  completedAt: number | undefined,
): ProjectStatus {
  return projectStatus(
    rows.map((row) => projectTaskFactsFromRow(row, failedTaskIds.has(row._id))),
    completedAt,
  );
}

/**
 * One task's stage, its display status, the reason it waits for a person, if
 * any, and whether it waits for its coordinator to answer a question.
 */
export function projectTaskView(
  row: ProjectTaskRow,
  failed: boolean,
): ProjectTaskView {
  const facts = projectTaskFactsFromRow(row, failed);
  return {
    stage: projectTaskStage(facts),
    displayStatus: projectTaskDisplayStatus(facts),
    needsYou: projectTaskNeedsYou(facts),
    waitingForCoordinator: projectTaskWaitsForCoordinator(facts),
    withCoordinator: facts.withCoordinator === true,
    running: projectTaskRunning(facts),
  };
}

/**
 * How one task shows (`projectTaskView`). `running`: its agent has a turn in
 * flight, so the working mark shows (`projectTaskRunning`).
 */
export interface ProjectTaskView {
  stage: ProjectTaskStage;
  displayStatus: ProjectTaskDisplayStatus;
  needsYou: NeedsYouReason | undefined;
  waitingForCoordinator: boolean;
  withCoordinator?: boolean;
  running: boolean;
}

/** What `listTaskReports` returns for one report or ask. */
export interface ProjectTaskReportRow {
  taskId: string;
  kind: "report" | "ask";
  text: string;
  state: "open" | "answered" | "closed";
  createdAt: number;
}

/** A task's open ask and its open reports, newest report first. */
export interface ProjectTaskNotes {
  ask: string | undefined;
  reports: string[];
}

/**
 * The open ask and open reports of each task, keyed by task id. Answered and
 * closed rows are left out. A report stays open until its task stops.
 */
export function projectTaskNotesByTask(
  rows: readonly ProjectTaskReportRow[],
): ReadonlyMap<string, ProjectTaskNotes> {
  const byTask = new Map<string, ProjectTaskNotes>();
  const newestFirst = [...rows].sort((a, b) => b.createdAt - a.createdAt);
  for (const row of newestFirst) {
    if (row.state !== "open") continue;
    const notes = byTask.get(row.taskId) ?? { ask: undefined, reports: [] };
    if (row.kind === "ask") notes.ask = notes.ask ?? row.text;
    else notes.reports.push(row.text);
    byTask.set(row.taskId, notes);
  }
  return byTask;
}

/**
 * What the projects list reads for each project (`listStatusesForRepo`):
 * the stage (`projectStage`) and task counts by display status, how many tasks need a
 * person, and whether its coordinator runs a turn now (`projectRunning`).
 */
export interface ProjectListStatus {
  stage: ProjectStage;
  counts: ProjectStatus["counts"];
  needsYouCount: number;
  running: boolean;
}

/**
 * A project's stage on a list: its status row's stage, or, while statuses
 * load, the stage its Done mark alone gives (`projectStage` with no tasks),
 * so a Done project never flashes in To Do.
 */
export function projectListStage(
  project: { completedAt?: number },
  status: Pick<ProjectListStatus, "stage"> | undefined,
): ProjectStage {
  return status?.stage ?? projectStage([], project.completedAt);
}

/**
 * A project row's leading mark in the Projects List (web sidebar, phone
 * List): the awaiting-answer mark, else the running glyph only while its
 * coordinator runs a turn (`projectRunning`), else none.
 */
export function projectListLeadingMark(
  project: { isAwaitingAnswer: boolean },
  status: Pick<ProjectListStatus, "running"> | undefined,
): "awaiting_answer" | "running" | undefined {
  if (project.isAwaitingAnswer) return "awaiting_answer";
  return status?.running === true ? "running" : undefined;
}

/**
 * Why a project on the list needs a person, in a few words, or undefined
 * when it does not.
 */
export function projectListNeedsYouLabel(
  status: ProjectListStatus,
): string | undefined {
  if (status.needsYouCount === 0) return undefined;
  return status.needsYouCount === 1
    ? "1 task needs you"
    : `${status.needsYouCount} tasks need you`;
}

/**
 * Archived tasks (launched or cancelled) out of all tasks, and the share as
 * a whole percent: the timeline's progress.
 */
export function projectArchivedShare(counts: ProjectStatus["counts"]): {
  archived: number;
  total: number;
  percent: number;
} {
  const total = PROJECT_TASK_DISPLAY_STATUSES.reduce(
    (sum, status) => sum + counts[status],
    0,
  );
  return {
    archived: counts.archived,
    total,
    percent: total > 0 ? Math.round((counts.archived / total) * 100) : 0,
  };
}

/**
 * A project task in To Do: until its chat has a message, the chat opens on
 * its prompt (title, prompt and an action) in place of an empty chat.
 */
export function showsProjectTaskPrompt(task: {
  projectId?: string;
  status: Doc<"agentTasks">["status"];
}): boolean {
  return task.projectId !== undefined && task.status === "todo";
}

/**
 * The prompt card's action: "with_eva" while the task is handed to the
 * coordinator (a quiet `WITH_COORDINATOR_LABEL` line, no button), else Start
 * (`agentTasks.startExecution`) on an approved todo task. None while a run
 * starts, or on a read-only (archived) task.
 */
export function projectTaskPromptAction(
  row: ProjectTaskRow,
  state: { hasActiveRun: boolean; readOnly: boolean },
): "start" | "with_eva" | undefined {
  if (state.readOnly || state.hasActiveRun || row.status !== "todo") {
    return undefined;
  }
  if (row.handedToCoordinatorAt !== undefined) return "with_eva";
  return row.approvedAt !== undefined ? "start" : undefined;
}

/** What `projectTaskSummaryLine` reads of an `agentTasks.listByProject` row. */
export interface SummarizableProjectTaskRow {
  numId?: number;
  taskNumber?: number;
  status: Doc<"agentTasks">["status"];
  phaseLabel?: string;
  prUrl?: string;
  prState?: Doc<"agentTasks">["prState"];
  mergedIntoTaskId?: string;
  archivedAt?: number;
}

/** "#9003" from a GitHub PR URL, else the URL's last path part. */
export function prShortLabel(prUrl: string): string {
  const prNumber = prNumberFromGithubUrl(prUrl);
  if (prNumber !== undefined) return `#${prNumber}`;
  return prUrl.split(/[?#]/)[0].split("/").filter(Boolean).pop() ?? prUrl;
}

function projectTaskReason(
  row: SummarizableProjectTaskRow,
  view: ProjectTaskView,
  facts: {
    ask: string | undefined;
    failed: boolean;
    mergedIntoNumId: number | undefined;
  },
): string {
  switch (view.displayStatus) {
    case "working":
      if (facts.ask !== undefined) return `Asks Eva: ${facts.ask}`;
      if (view.waitingForCoordinator) return WAITING_FOR_COORDINATOR_LABEL;
      return facts.failed
        ? "Run failed, Eva will retry"
        : PROJECT_TASK_DISPLAY_STATUS_LABELS.working;
    case "idle":
      if (view.stage === "in_review") {
        if (row.prState === "draft") return "Draft PR";
        if (row.prState === "merged") return "PR merged";
        return WITH_COORDINATOR_LABEL;
      }
      return view.withCoordinator === true
        ? WITH_COORDINATOR_LABEL
        : "Waiting for a free slot";
    case "archived":
      if (row.archivedAt !== undefined) return archiveCopy("task").state;
      if (row.status === "cancelled") {
        return facts.mergedIntoNumId !== undefined
          ? `Added to #${facts.mergedIntoNumId}`
          : "Cancelled";
      }
      return row.prState === "merged" ? "Merged" : "Done";
    case "blocked":
      break;
  }
  if (facts.ask !== undefined) return `Asks: ${facts.ask}`;
  if (view.needsYou === "review" && row.prUrl !== undefined) {
    return `${NEEDS_YOU_LABELS.review} PR ${prShortLabel(row.prUrl)}`;
  }
  return view.needsYou !== undefined
    ? NEEDS_YOU_LABELS[view.needsYou]
    : PROJECT_TASK_DISPLAY_STATUS_LABELS.blocked;
}

/**
 * A project task row's second line, one plain sentence for web and phone:
 * "#12 · #904 · Needs you: review PR #9003 · api · Phase 2 · 1 report". The
 * project task number, the task's own number, the one reason for its display status (a Needs you task's reason
 * or open question, Idle's wait or "With Eva", Archived's end), the repo when it is not the project's (`otherRepoLabel`), the phase,
 * and the open report count.
 */
export function projectTaskSummaryLine(
  row: SummarizableProjectTaskRow,
  view: ProjectTaskView,
  extra: {
    notes: ProjectTaskNotes | undefined;
    failed: boolean;
    otherRepoLabel: string | undefined;
    numIdOf?: (taskId: string) => number | undefined;
    open?: boolean;
  },
): string {
  const reports = extra.notes?.reports.length ?? 0;
  return [
    row.taskNumber !== undefined ? `#${row.taskNumber}` : undefined,
    row.numId !== undefined ? `#${row.numId}` : undefined,
    extra.open === true ? "Open" : undefined,
    projectTaskReason(row, view, {
      ask: extra.notes?.ask,
      failed: extra.failed,
      mergedIntoNumId:
        row.mergedIntoTaskId !== undefined
          ? extra.numIdOf?.(row.mergedIntoTaskId)
          : undefined,
    }),
    extra.otherRepoLabel,
    row.phaseLabel,
    reports === 0 ? undefined : reports === 1 ? "1 report" : `${reports} reports`,
  ]
    .filter((part) => part !== undefined && part !== "")
    .join(" · ");
}

/**
 * One PR of a project's task (`pullRequests.listForProject`): the task list's
 * Pull requests group shows one row per PR, so a reused task's PRs each get
 * their own row.
 */
export interface ProjectPullRequest {
  prUrl: string;
  title?: string;
  state: PrState;
  repoName?: string;
  taskTitle: string;
  taskNumId?: number;
  createdAt: number;
}

/** The Pull requests group's rows: every task's PRs, newest first. */
export function projectPullRequestsNewestFirst<Row extends ProjectPullRequest>(
  rows: readonly Row[],
): Row[] {
  return [...rows].sort((a, b) => b.createdAt - a.createdAt);
}

/** A Pull requests row's title: the PR's own title, else its task's. */
export function projectPullRequestTitle(pr: ProjectPullRequest): string {
  return pr.title || pr.taskTitle;
}

/**
 * A task's own stage in words, for its header: To do, Working, In review,
 * Done or Cancelled. The Tasks list groups by display status instead (a task
 * in review sits under "Needs you" there).
 */
export function projectTaskStageLabel(stage: ProjectTaskStage): string {
  switch (stage) {
    case "todo":
      return "To do";
    case "in_progress":
      return "Working";
    case "in_review":
      return "In review";
    case "launched":
      return "Done";
    case "cancelled":
      return "Cancelled";
  }
}

/**
 * A project task's live status for its link hover card: its view (status
 * icon) and its own stage in words, from the project's task list
 * (`agentTasks.listByProject`). Null for a task not in the list (archived) or
 * locked to the reader.
 */
export function projectTaskLinkStatus<Row extends ProjectTaskRow>(
  rows: readonly Row[],
  taskId: string,
  failedTaskIds: ReadonlySet<string>,
): { view: ProjectTaskView; stageLabel: string } | null {
  const row = rows.find((entry) => entry._id === taskId);
  if (!row || row.locked === true) return null;
  const view = projectTaskView(row, failedTaskIds.has(row._id));
  return { view, stageLabel: projectTaskStageLabel(view.stage) };
}

/** What `projectTaskFacts` reads of a project task (its `agentTasks` row). */
export interface FactsProjectTaskRow extends ProjectTaskRow {
  repoId?: string;
  linkedRepoIds?: readonly string[];
  phaseLabel?: string;
  archivedAt?: number;
}

/**
 * A project task's status and PR line under its title in its header, for
 * web and phone: the plain text
 * "Working · Phase 2 · docs", then its PR links, newest first (a reopened
 * task's new PR before its merged one). The text is the task's own
 * stage (`projectTaskStageLabel`: "In review", not the list's "Needs you"
 * group), the phase, and on a multi-repo task
 * each repo without a PR. A PR link names its repo on a multi-repo task, so
 * each repo shows once. A `listByProject` row carries the server's facts; a
 * bare task row reads as never failed.
 */
export function projectTaskFacts<
  Pr extends {
    prUrl: string;
    state: PrState;
    repoId: string;
    repoName: string;
    createdAt: number;
  },
>(
  row: FactsProjectTaskRow,
  repos: ReadonlyArray<{
    _id: string;
    name: string;
    label?: string;
    rootDirectory?: string;
  }>,
  prs: readonly Pr[],
): {
  text: string;
  prs: Array<Pr & { label: string }>;
} {
  const view = projectTaskView(row, false);
  const status = row.archivedAt !== undefined ? archiveCopy("task").state : projectTaskStageLabel(view.stage);
  const linked = row.linkedRepoIds ?? [];
  const multiRepo = linked.length > 0;
  const repoLabel = (repoId: string) => {
    const repo = repos.find((entry) => entry._id === repoId);
    return repo ? repoDisplayLabel(repo) : undefined;
  };
  const prRepoIds = new Set(prs.map((pr) => pr.repoId));
  const reposWithoutPr = multiRepo
    ? [row.repoId, ...linked].flatMap((repoId) =>
        repoId === undefined || prRepoIds.has(repoId) ? [] : [repoLabel(repoId)],
      )
    : [];
  return {
    text: [
      status,
      row.phaseLabel,
      ...reposWithoutPr,
    ]
      .filter((part) => part !== undefined && part !== "")
      .join(" · "),
    prs: [...prs].sort((a, b) => b.createdAt - a.createdAt).map((pr) => ({
      ...pr,
      label: [
        multiRepo ? (repoLabel(pr.repoId) ?? pr.repoName) : undefined,
        prShortLabel(pr.prUrl),
      ]
        .filter((part) => part !== undefined && part !== "")
        .join(" "),
    })),
  };
}

/**
 * A Pull requests row's second line: "#9003 · Open · via #904", with the
 * repo for a PR outside the project's repo ("#12 · Open · api · via #904").
 */
export function projectPullRequestLine(pr: ProjectPullRequest): string {
  return [
    prShortLabel(pr.prUrl),
    prStateLabel(pr.state),
    pr.repoName || undefined,
    pr.taskNumId !== undefined ? `via #${pr.taskNumId}` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}

/** The task counts as one muted line: "2 needs you · 3 working · 1 archived". */
export function projectStatusCountsLine(
  counts: ProjectStatus["counts"],
): string {
  return PROJECT_TASK_DISPLAY_STATUSES.filter((status) => counts[status] > 0)
    .map(
      (status) =>
        `${counts[status]} ${PROJECT_TASK_DISPLAY_STATUS_LABELS[status].toLowerCase()}`,
    )
    .join(" · ");
}

/**
 * The progress bar's coloured parts, in `PROJECT_TASK_DISPLAY_STATUSES`
 * order: each non-empty display status's share of the tasks and where it
 * starts, both from 0 to 1.
 */
export function projectStatusSegments(
  status: Pick<ProjectStatus, "counts">,
): Array<{ status: ProjectTaskDisplayStatus; ratio: number; offset: number }> {
  const { total } = projectArchivedShare(status.counts);
  const segments: Array<{
    status: ProjectTaskDisplayStatus;
    ratio: number;
    offset: number;
  }> = [];
  let offset = 0;
  for (const displayStatus of PROJECT_TASK_DISPLAY_STATUSES) {
    const count = status.counts[displayStatus];
    if (count === 0) continue;
    const ratio = count / total;
    segments.push({ status: displayStatus, ratio, offset });
    offset += ratio;
  }
  return segments;
}

/** The fields `projectTaskStatusSections` reads from an `agentTasks.listByProject` row. */
export interface SectionableProjectTaskRow extends ProjectTaskRow {
  createdAt: number;
  lastRunStartedAt?: number;
}

function archivedTaskView(row: ProjectTaskRow): ProjectTaskView {
  return {
    ...projectTaskView(row, false),
    displayStatus: "archived",
    needsYou: undefined,
    waitingForCoordinator: false,
  };
}

/**
 * A project's task list: one section per display status that has tasks
 * (Needs you, Working, Idle, Archived), each row with its view. Tasks
 * archived on their own (`archivedRows`, `listByProject` with `archived`)
 * join Archived beside the done and cancelled tasks. Idle keeps the
 * project's order (`taskNumber`); every other section puts the latest run
 * first, else the newest task. Every section but Archived starts open.
 */
export function projectTaskStatusSections<
  Row extends SectionableProjectTaskRow,
>(
  rows: readonly Row[],
  failedTaskIds: ReadonlySet<string>,
  archivedRows: readonly Row[] = [],
): Array<{
  status: ProjectTaskDisplayStatus;
  tasks: Array<{ row: Row; view: ProjectTaskView }>;
  defaultOpen: boolean;
}> {
  const viewed = [
    ...rows.map((row) => ({
      row,
      view: projectTaskView(row, failedTaskIds.has(row._id)),
    })),
    ...archivedRows.map((row) => ({ row, view: archivedTaskView(row) })),
  ];
  const lastRun = (row: Row) => row.lastRunStartedAt ?? row.createdAt;
  return PROJECT_TASK_DISPLAY_STATUSES.flatMap((status) => {
    const matching = viewed.filter(
      (task) => task.view.displayStatus === status,
    );
    if (matching.length === 0) return [];
    const tasks =
      status === "idle"
        ? matching
        : matching.sort((a, b) => lastRun(b.row) - lastRun(a.row));
    return [{ status, tasks, defaultOpen: status !== "archived" }];
  });
}

/**
 * How the Projects list (web sidebar, phone) groups its rows: by status
 * (`projectListSection`, the default), by app (each app a group) or by
 * derived stage. The choice is saved per device.
 */
export const PROJECT_LIST_GROUPINGS = ["status", "app", "stage"] as const;
export type ProjectListGrouping = (typeof PROJECT_LIST_GROUPINGS)[number];
export const DEFAULT_PROJECT_LIST_GROUPING: ProjectListGrouping = "status";

export const PROJECT_LIST_GROUPING_LABELS: Record<ProjectListGrouping, string> =
  {
    status: "Status",
    app: "App",
    stage: "Stage",
  };

/**
 * A project row's section (`listSection`): its coordinator's question or
 * turn (`projectListLeadingMark`), else its sandbox.
 */
export function projectListSection(
  project: { isAwaitingAnswer: boolean; sandboxStatus?: SandboxStatus },
  status: Pick<ProjectListStatus, "running"> | undefined,
): ListSection {
  const mark = projectListLeadingMark(project, status);
  return listSection({
    awaitingAnswer: mark === "awaiting_answer",
    working: mark === "running",
    sandbox: projectSandboxDisplayStatus(project),
  });
}

export function isProjectListGrouping(
  value: string,
): value is ProjectListGrouping {
  return PROJECT_LIST_GROUPINGS.some((grouping) => grouping === value);
}

/**
 * How the Projects list (web sidebar, phone) orders its rows inside a group.
 * The choice is saved per device.
 */
export const PROJECT_LIST_SORT_ORDERS = [
  "updated_at",
  "created_at",
  "title",
] as const;
export type ProjectListSortOrder = (typeof PROJECT_LIST_SORT_ORDERS)[number];

export const PROJECT_LIST_SORT_LABELS: Record<ProjectListSortOrder, string> = {
  updated_at: "Recently updated",
  created_at: "Recently created",
  title: "Name",
};

/** "Sort apps" in the Projects list: the Sessions orders in project words. */
export const PROJECT_APP_SORT_LABELS: Record<AppSortOrder, string> = {
  updated_at: "Recently updated",
  created_at: "Recently created",
  manual: "App order",
};

/** The Projects list options saved per device: sort orders and "Show all projects". */
export interface ProjectListSettings {
  appSortOrder: AppSortOrder;
  projectSortOrder: ProjectListSortOrder;
  showAll: boolean;
}

/** Apps keep the rail's order; projects show the latest change first; only mine. */
export const DEFAULT_PROJECT_LIST_SETTINGS: ProjectListSettings = {
  appSortOrder: "manual",
  projectSortOrder: "updated_at",
  showAll: false,
};

export const SHOW_ALL_PROJECTS_LABEL = "Show all projects";

/** The saved settings, with any unknown value back at its default. */
export function parseProjectListSettings(raw: {
  appSortOrder?: string;
  projectSortOrder?: string;
  showAll?: boolean;
}): ProjectListSettings {
  return {
    appSortOrder:
      APP_SORT_ORDERS.find((order) => order === raw.appSortOrder) ??
      DEFAULT_PROJECT_LIST_SETTINGS.appSortOrder,
    projectSortOrder:
      PROJECT_LIST_SORT_ORDERS.find((order) => order === raw.projectSortOrder) ??
      DEFAULT_PROJECT_LIST_SETTINGS.projectSortOrder,
    showAll: raw.showAll ?? DEFAULT_PROJECT_LIST_SETTINGS.showAll,
  };
}

/**
 * Keeps only the projects `userId` created or leads (Projects list with "Show
 * all projects" off). Stays `undefined` (loading) while the rows or the
 * current user are still loading.
 */
export function filterProjectsOwnedBy<
  T extends { userId: string; projectLead?: string },
>(projects: T[] | undefined, userId: string | undefined): T[] | undefined {
  if (projects === undefined || userId === undefined) return undefined;
  return projects.filter(
    (project) => project.userId === userId || project.projectLead === userId,
  );
}

interface ProjectActivity {
  _creationTime: number;
  updatedAt?: number;
  lastPersonMessageAt?: number;
  lastTurnFinishedAt?: number;
}

/**
 * When a project last moved, for "Recently updated": an edit, a person's
 * message in its chat, or a finished coordinator turn. Chat activity stamps
 * its own fields and leaves `updatedAt` alone.
 */
export function projectActivityAt(project: ProjectActivity): number {
  return Math.max(
    project._creationTime,
    project.updatedAt ?? 0,
    project.lastPersonMessageAt ?? 0,
    project.lastTurnFinishedAt ?? 0,
  );
}

export function sortProjectsForList<
  T extends ProjectActivity & { title: string },
>(projects: readonly T[], order: ProjectListSortOrder): T[] {
  return [...projects].sort((a, b) =>
    order === "title"
      ? a.title.localeCompare(b.title)
      : order === "updated_at"
        ? projectActivityAt(b) - projectActivityAt(a)
        : b._creationTime - a._creationTime,
  );
}

/** The apps in `order`; "Recently updated" ranks each app by its latest project activity. */
export function sortProjectAppsForList<
  A extends { _id: string; _creationTime: number },
>(
  apps: A[],
  projects: ReadonlyArray<ProjectActivity & { repoId: string }>,
  order: AppSortOrder,
): A[] {
  const latestByAppId = new Map<string, number>();
  for (const project of projects) {
    latestByAppId.set(
      project.repoId,
      Math.max(
        latestByAppId.get(project.repoId) ?? 0,
        projectActivityAt(project),
      ),
    );
  }
  return sortAppsForSidebar(apps, order, latestByAppId);
}

/**
 * The Details tab's "Use project branch" row: shown on an older project whose
 * child-task PRs still target the base branch (`usesProjectBranch` unset),
 * until it switches (`projects.switchToProjectBranch`). Not on an archived one.
 */
export const USE_PROJECT_BRANCH_LABEL = "Use project branch";
export function canSwitchToProjectBranch(project: {
  usesProjectBranch?: boolean;
  archivedAt?: number;
}): boolean {
  return project.usesProjectBranch !== true && project.archivedAt === undefined;
}

/** The project fields' model budget rows, the same words on the web and the phone. */
export const MODEL_BUDGET_LABELS = {
  section: "Models",
  coordinatorModel: "Eva",
  taskModel: "Tasks",
  maxOpusTasks: "Opus tasks at once",
} as const;
