import type { Doc } from "@eva/backend";
import dayjs from "./utils/dayjs";
import { listSection, type ListSection } from "./listSections";
import {
  projectSandboxDisplayStatus,
  type SandboxStatus,
} from "./sandboxStatus";
import type { PrState } from "./prState";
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
import type { TaskStatus } from "./taskMeta";
import { workCreatedAt } from "./quickTaskFilters";

export const PROJECT_FIXED_TAB_LABEL = {
  overview: "Details",
  eva: "Eva",
} as const;

export const PROJECT_DOCUMENTS_TAB = "documents";
export const PROJECT_DOCUMENT_PARAM = "doc";

export function projectLinkedTaskNumId(
  tasks: ReadonlyArray<{ _id: string; numId?: number; locked?: boolean }>,
  sessionId: string,
): number | undefined {
  return tasks.find((row) => row._id === sessionId && row.locked !== true)?.numId;
}

export const PROJECT_ROUTINES_TAB = "routines";
export const PROJECT_ROUTINES_TAB_LABEL = "Routines";
export const ROUTINES_EMPTY_LABEL = "No routines";
export const ROUTINE_LAST_RUN_FAILED_LABEL = "Last run failed";

const ROUTINE_TIME_FORMAT = "MMM D, h:mm A";

export function routineStartLabel(scheduledAt: number): string {
  return `Starts ${dayjs(scheduledAt).format(ROUTINE_TIME_FORMAT)}`;
}

export function recurringRoutineLabel(row: {
  trigger: RoutineTrigger;
  nextRunAt?: number;
}): string {
  const when = routineTriggerText(row.trigger);
  return row.nextRunAt === undefined
    ? when
    : `${when} · Next ${dayjs(row.nextRunAt).format(ROUTINE_TIME_FORMAT)}`;
}

export function routineTitle(row: { numId?: number; title: string }): string {
  return row.numId !== undefined ? `#${row.numId} ${row.title}` : row.title;
}

export const PROJECT_STAGES = [
  "todo",
  "in_progress",
  "done",
] as const satisfies readonly ProjectStage[];

export const PROJECT_LIST_HIDDEN_STAGES = [
  "done",
] as const satisfies readonly ProjectStage[];

export const PROJECT_LIST_STAGES = PROJECT_STAGES.filter(
  (stage) => !PROJECT_LIST_HIDDEN_STAGES.some((hidden) => hidden === stage),
);

export const PROJECT_STAGE_LABELS: Record<ProjectStage, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  done: "Done",
};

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

export const NEEDS_YOU_LABELS: Record<NeedsYouReason, string> = {
  usage_limit: "Usage limit",
  failed: "Failed twice",
  stopped: "Run stopped",
  pr_closed: "PR closed",
  review: "Needs you: review",
  question: "Asks you a question",
};

export const WAITING_FOR_COORDINATOR_LABEL = "Waiting for coordinator";

export const WITH_COORDINATOR_LABEL = "With Eva";

export type TaskHandoff = NonNullable<Doc<"sessions">["handoff"]>;

type HandoffRow = {
  handoff?: TaskHandoff;
  approvedAt?: number;
  handedToCoordinatorAt?: number;
};

/** The two timestamps are rows from before `handoff`, until the migration has run. */
export function taskHandoff(row: HandoffRow): TaskHandoff | undefined {
  if (row.handoff !== undefined) return row.handoff;
  if (row.handedToCoordinatorAt !== undefined) return "with_coordinator";
  return row.approvedAt !== undefined ? "ready" : undefined;
}

export function taskHandoffFacts(row: HandoffRow & { workStatus: TaskStatus }) {
  const handoff = taskHandoff(row);
  return {
    approved: handoff !== undefined,
    withCoordinator:
      row.workStatus === "todo" && handoff === "with_coordinator",
  };
}

export interface ProjectTaskRow extends HandoffRow {
  _id: string;
  numId?: number;
  workStatus: TaskStatus;
  prState?: Doc<"sessions">["prState"];
  run?: Doc<"sessions">["run"];
  coordinatorRetries?: number;
  locked?: boolean;
  facts?: ProjectTaskFacts;
}

export function projectTaskFactsFromRow(
  row: ProjectTaskRow,
  failed: boolean,
): ProjectTaskFacts {
  if (row.facts !== undefined) return row.facts;
  const scheduled = row.run !== undefined;
  const handoff = taskHandoffFacts(row);
  return {
    id: row._id,
    numId: row.numId,
    status: row.workStatus,
    prState: row.prState,
    approved: row.locked === true || handoff.approved,
    withCoordinator: handoff.withCoordinator,
    halted: failed && !scheduled ? "failed" : undefined,
    usageLimited: false,
    runPending: false,
    turnOpen: false,
    scheduled,
    coordinatorRetries: row.coordinatorRetries,
    opus: false,
  };
}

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

export interface ProjectTaskView {
  stage: ProjectTaskStage;
  displayStatus: ProjectTaskDisplayStatus;
  needsYou: NeedsYouReason | undefined;
  waitingForCoordinator: boolean;
  withCoordinator?: boolean;
  running: boolean;
}

export interface ProjectTaskReportRow {
  sessionId?: string;
  kind: "report" | "ask";
  text: string;
  state: "open" | "answered" | "closed";
  createdAt: number;
}

export interface ProjectTaskNotes {
  ask: string | undefined;
  reports: string[];
}

export function projectTaskNotesByTask(
  rows: readonly ProjectTaskReportRow[],
): ReadonlyMap<string, ProjectTaskNotes> {
  const byTask = new Map<string, ProjectTaskNotes>();
  const newestFirst = [...rows].sort((a, b) => b.createdAt - a.createdAt);
  for (const row of newestFirst) {
    if (row.state !== "open" || row.sessionId === undefined) continue;
    const notes = byTask.get(row.sessionId) ?? { ask: undefined, reports: [] };
    if (row.kind === "ask") notes.ask = notes.ask ?? row.text;
    else notes.reports.push(row.text);
    byTask.set(row.sessionId, notes);
  }
  return byTask;
}

export interface ProjectListStatus {
  stage: ProjectStage;
  counts: ProjectStatus["counts"];
  needsYouCount: number;
  running: boolean;
}

export function projectListStage(
  project: { completedAt?: number },
  status: Pick<ProjectListStatus, "stage"> | undefined,
): ProjectStage {
  return status?.stage ?? projectStage([], project.completedAt);
}

export function projectListLeadingMark(
  project: { isAwaitingAnswer: boolean },
  status: Pick<ProjectListStatus, "running"> | undefined,
): "awaiting_answer" | "running" | undefined {
  if (project.isAwaitingAnswer) return "awaiting_answer";
  return status?.running === true ? "running" : undefined;
}

export function projectListNeedsYouLabel(
  status: ProjectListStatus,
): string | undefined {
  if (status.needsYouCount === 0) return undefined;
  return status.needsYouCount === 1
    ? "1 task needs you"
    : `${status.needsYouCount} tasks need you`;
}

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

export function showsProjectTaskPrompt(task: {
  projectId?: string;
  workStatus?: TaskStatus;
}): boolean {
  return task.projectId !== undefined && task.workStatus === "todo";
}

export function projectTaskPromptAction(
  row: ProjectTaskRow,
  state: { hasActiveRun: boolean; readOnly: boolean },
): "start" | "with_eva" | undefined {
  if (state.readOnly || state.hasActiveRun || row.workStatus !== "todo") {
    return undefined;
  }
  switch (taskHandoff(row)) {
    case "with_coordinator":
      return "with_eva";
    case "ready":
      return "start";
    case undefined:
      return undefined;
  }
}

export interface SummarizableProjectTaskRow {
  numId?: number;
  workStatus: TaskStatus;
  phaseLabel?: string;
  prUrl?: string;
  prState?: Doc<"sessions">["prState"];
  mergedIntoSessionId?: string;
  deletedAt?: number;
}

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
      if (row.deletedAt !== undefined) return archiveCopy("task").state;
      if (row.workStatus === "cancelled") {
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

function projectTaskNumberLabel(
  row: Pick<SummarizableProjectTaskRow, "numId">,
): string | undefined {
  return row.numId !== undefined ? `#${row.numId}` : undefined;
}

interface ProjectTaskLineExtra {
  notes: ProjectTaskNotes | undefined;
  failed: boolean;
  otherRepoLabel: string | undefined;
  numIdOf?: (sessionId: string) => number | undefined;
  open?: boolean;
}

function projectTaskReasonFor(
  row: SummarizableProjectTaskRow,
  view: ProjectTaskView,
  extra: ProjectTaskLineExtra,
): string {
  return projectTaskReason(row, view, {
    ask: extra.notes?.ask,
    failed: extra.failed,
    mergedIntoNumId:
      row.mergedIntoSessionId !== undefined
        ? extra.numIdOf?.(row.mergedIntoSessionId)
        : undefined,
  });
}

export function projectTaskSummaryLine(
  row: SummarizableProjectTaskRow,
  view: ProjectTaskView,
  extra: ProjectTaskLineExtra,
): string {
  const reports = extra.notes?.reports.length ?? 0;
  return [
    projectTaskNumberLabel(row),
    extra.open === true ? "Open" : undefined,
    projectTaskReasonFor(row, view, extra),
    extra.otherRepoLabel,
    row.phaseLabel,
    reports === 0 ? undefined : reports === 1 ? "1 report" : `${reports} reports`,
  ]
    .filter((part) => part !== undefined && part !== "")
    .join(" · ");
}

export interface ProjectTaskRowLine {
  number: string | undefined;
  actionReason: string | undefined;
  full: string;
}

export function projectTaskRowLine(
  row: SummarizableProjectTaskRow,
  view: ProjectTaskView,
  extra: ProjectTaskLineExtra,
): ProjectTaskRowLine {
  const needsAction =
    view.displayStatus === "blocked" ||
    (view.displayStatus === "working" &&
      (extra.failed || extra.notes?.ask !== undefined));
  return {
    number: projectTaskNumberLabel(row),
    actionReason: needsAction ? projectTaskReasonFor(row, view, extra) : undefined,
    full: projectTaskSummaryLine(row, view, extra),
  };
}

export interface ProjectPullRequest {
  prUrl: string;
  title?: string;
  state: PrState;
  repoName?: string;
  taskTitle: string;
  taskNumId?: number;
  createdAt: number;
}

export function projectPullRequestsNewestFirst<Row extends ProjectPullRequest>(
  rows: readonly Row[],
): Row[] {
  return [...rows].sort((a, b) => b.createdAt - a.createdAt);
}

export function projectPullRequestTitle(pr: ProjectPullRequest): string {
  return pr.title || pr.taskTitle;
}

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

export function projectTaskLinkStatus<Row extends ProjectTaskRow>(
  rows: readonly Row[],
  sessionId: string,
  failedTaskIds: ReadonlySet<string>,
): { view: ProjectTaskView; stageLabel: string } | null {
  const row = rows.find((entry) => entry._id === sessionId);
  if (!row || row.locked === true) return null;
  const view = projectTaskView(row, failedTaskIds.has(row._id));
  return { view, stageLabel: projectTaskStageLabel(view.stage) };
}

export interface FactsProjectTaskRow extends ProjectTaskRow {
  repoId?: string;
  linkedRepoIds?: readonly string[];
  phaseLabel?: string;
  deletedAt?: number;
}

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
  const status = row.deletedAt !== undefined ? archiveCopy("task").state : projectTaskStageLabel(view.stage);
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

export function projectPullRequestLine(pr: ProjectPullRequest): string {
  return [
    prShortLabel(pr.prUrl),
    pr.repoName || undefined,
    pr.taskNumId !== undefined ? `via #${pr.taskNumId}` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}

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

export interface SectionableProjectTaskRow extends ProjectTaskRow {
  _creationTime: number;
  createdAt?: number;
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
  const lastRun = (row: Row) => row.lastRunStartedAt ?? workCreatedAt(row);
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
 * turn (`projectListLeadingMark`), then `unread`, else its sandbox.
 */
export function projectListSection(
  project: { isAwaitingAnswer: boolean; sandboxStatus?: SandboxStatus },
  status: Pick<ProjectListStatus, "running"> | undefined,
  unread: boolean,
): ListSection {
  const mark = projectListLeadingMark(project, status);
  return listSection({
    awaitingAnswer: mark === "awaiting_answer",
    working: mark === "running",
    unread,
    sandbox: projectSandboxDisplayStatus(project),
  });
}

export function isProjectListGrouping(
  value: string,
): value is ProjectListGrouping {
  return PROJECT_LIST_GROUPINGS.some((grouping) => grouping === value);
}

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

export const PROJECT_APP_SORT_LABELS: Record<AppSortOrder, string> = {
  updated_at: "Recently updated",
  created_at: "Recently created",
  manual: "App order",
};

export interface ProjectListSettings {
  appSortOrder: AppSortOrder;
  projectSortOrder: ProjectListSortOrder;
  showAll: boolean;
}

export const DEFAULT_PROJECT_LIST_SETTINGS: ProjectListSettings = {
  appSortOrder: "manual",
  projectSortOrder: "updated_at",
  showAll: false,
};

export const SHOW_ALL_PROJECTS_LABEL = "Show all projects";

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

export const USE_PROJECT_BRANCH_LABEL = "Use project branch";
export function canSwitchToProjectBranch(project: {
  usesProjectBranch?: boolean;
  archivedAt?: number;
}): boolean {
  return project.usesProjectBranch !== true && project.archivedAt === undefined;
}

export const MODEL_BUDGET_LABELS = {
  section: "Models",
  coordinatorModel: "Eva",
  taskModel: "Tasks",
  maxOpusTasks: "Opus tasks at once",
} as const;
