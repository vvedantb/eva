import { readTaskReportsInState } from "./reports";
import type { Infer } from "convex/values";
import { isAgentTranscriptMessage } from "@eva/shared";
import {
  projectStage,
  projectTaskNeedsYou,
  projectTaskStage,
  projectTaskWaitsForCoordinator,
  type ProjectStage,
  type ProjectTaskFacts,
} from "@eva/shared/projectStatus";
import { formatInTimeZone } from "@eva/shared/timeZone";
import type { DatabaseReader } from "../_generated/server";
import { taskScheduledAt } from "../_agentTasks/runState";
import type { Doc, Id } from "../_generated/dataModel";
import { hasTaskAccess } from "../functions";
import { findWorkChat } from "../_sessions/ownerState";
import {
  projectTaskFactsValidator,
  projectTaskRowValidator,
} from "../_validators/projectTasks";
import {
  listProjectTasks,
  loadProjectFactsContext,
  projectTaskFacts,
  taskLabel,
} from "./scheduler";

/**
 * Every child task's facts for the project (by task id, in no set order) and
 * whether its coordinator has a turn open. The one loader the list queries share.
 */
export async function loadProjectTaskFacts(
  db: DatabaseReader,
  project: Doc<"projects">,
): Promise<{
  byId: Map<string, ProjectTaskFacts>;
  coordinatorBusy: boolean;
}> {
  const [tasks, context] = await Promise.all([
    listProjectTasks(db, project._id),
    loadProjectFactsContext(db, project, Date.now()),
  ]);
  const facts = await Promise.all(
    tasks.map((task) => projectTaskFacts(db, context, task)),
  );
  return {
    byId: new Map(facts.map((fact) => [fact.id, fact])),
    coordinatorBusy: context.coordinatorBusy,
  };
}

/** The project's stage (`projectStage`): what lists and MCP report as its status. */
export async function derivedProjectStage(
  db: DatabaseReader,
  project: Doc<"projects">,
): Promise<ProjectStage> {
  const tasks = await listProjectTasks(db, project._id);
  return projectStage(tasks, project.completedAt);
}

/** At most this many tasks go into the coordinator's prompt table. */
export const PROJECT_TASK_TABLE_PROMPT_LIMIT = 60;

const ROW_TEXT_MAX = 300;

export { projectTaskFactsValidator, projectTaskRowValidator };

export type ProjectTaskRow = Infer<typeof projectTaskRowValidator>;

function clip(text: string): string {
  return text.length > ROW_TEXT_MAX ? `${text.slice(0, ROW_TEXT_MAX)}…` : text;
}

const ASSISTANT_ROWS_SCANNED_FOR_LATEST_REPLY = 20;

async function latestRealAssistantReply(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<string | undefined> {
  const work = await findWorkChat(db, { kind: "task", task });
  if (!work) return undefined;
  const recent = await db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q.eq("parentId", work.chat._id).eq("role", "assistant"),
    )
    .order("desc")
    .take(ASSISTANT_ROWS_SCANNED_FOR_LATEST_REPLY);
  return recent
    .find((row) => isAgentTranscriptMessage(row) && row.content.trim() !== "")
    ?.content.trim();
}

async function taskRow(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
  facts: ProjectTaskFacts,
  coordinatorLastTurnAt: number,
): Promise<ProjectTaskRow> {
  const stage = projectTaskStage(facts);
  const [reports, repo] = await Promise.all([
    readTaskReportsInState(db, task._id, "open"),
    task.repoId ? db.get(task.repoId) : null,
  ]);
  const ask = reports.find((row) => row.kind === "ask");
  const newReports = reports
    .filter(
      (row) => row.kind === "report" && row.createdAt > coordinatorLastTurnAt,
    )
    .map((row) => clip(row.text));
  const showLatestReply =
    !ask &&
    newReports.length === 0 &&
    stage !== "launched" &&
    stage !== "cancelled";
  const latestReply = showLatestReply
    ? await latestRealAssistantReply(db, task)
    : undefined;
  return {
    locked: false,
    taskId: task._id,
    taskNumber: task.taskNumber,
    title: task.title,
    status: task.status,
    stage,
    withCoordinator: facts.withCoordinator === true,
    phaseLabel: task.phaseLabel,
    repoId: task.repoId,
    repo: repo ? `${repo.owner}/${repo.name}` : undefined,
    prState: task.prState,
    prUrl: task.prUrl,
    needsYou: projectTaskNeedsYou(facts),
    waitingForCoordinator: projectTaskWaitsForCoordinator(facts),
    scheduledAt: taskScheduledAt(task),
    openAsk: ask ? clip(ask.text) : undefined,
    newReports,
    latestReply: latestReply === undefined ? undefined : clip(latestReply),
    coordinatorRetries: task.coordinatorRetries ?? 0,
  };
}

/**
 * The project's task rows in `taskNumber` order. With `userId`, a task in a
 * repo that user cannot open is a locked row. With `include`, only the tasks
 * it keeps get a row, so a caller that needs a few rows skips the facts of
 * the rest.
 */
export async function loadProjectTaskRows(
  db: DatabaseReader,
  project: Doc<"projects">,
  userId: Id<"users"> | undefined,
  include?: (task: Doc<"agentTasks">) => Promise<boolean>,
): Promise<ProjectTaskRow[]> {
  const [tasks, context, coordinator] = await Promise.all([
    listProjectTasks(db, project._id).then(async (all) => {
      if (!include) return all;
      const kept = await Promise.all(all.map(include));
      return all.filter((_, index) => kept[index]);
    }),
    loadProjectFactsContext(db, project, Date.now()),
    db
      .query("sessions")
      .withIndex("by_owner_project", (q) =>
        q.eq("owner.projectId", project._id),
      )
      .unique(),
  ]);
  const coordinatorLastTurnAt = coordinator?.lastTurnFinishedAt ?? 0;
  tasks.sort((a, b) => (a.taskNumber ?? 0) - (b.taskNumber ?? 0));
  return await Promise.all(
    tasks.map(async (task): Promise<ProjectTaskRow> => {
      if (userId !== undefined && !(await hasTaskAccess(db, task, userId))) {
        return { locked: true, taskId: task._id };
      }
      const facts = await projectTaskFacts(db, context, task);
      return await taskRow(db, task, facts, coordinatorLastTurnAt);
    }),
  );
}

function formatRow(row: ProjectTaskRow, timeZone: string): string {
  if (row.locked) return `| (a task in a repo you cannot open) | | | | | |`;
  const state =
    row.scheduledAt !== undefined
      ? `scheduled · ${formatInTimeZone(row.scheduledAt, timeZone)}`
      : row.waitingForCoordinator
        ? "waiting for you (it asked)"
        : row.needsYou
          ? `${row.stage}, needs a person: ${row.needsYou}`
          : row.withCoordinator
            ? "todo, handed to you (start_task or merge_task_into)"
            : row.stage;
  const notes = [
    row.openAsk ? `asks: ${row.openAsk}` : "",
    ...row.newReports.map((text) => `report: ${text}`),
    row.latestReply ? `latest reply: ${row.latestReply}` : "",
  ]
    .filter((text) => text !== "")
    .join(" / ")
    .replaceAll("|", "/")
    .replaceAll("\n", " ");
  return `| ${taskLabel(row).replaceAll("|", "/")} (${row.taskId}) | ${state} | ${row.phaseLabel ?? ""} | ${row.repo ?? ""} | ${row.prState ?? "no PR"} | ${notes} |`;
}

/**
 * The coordinator's task table: number, title and id, state, phase, repo, PR
 * state (a scheduled task's start in the person's `timeZone`), and open asks
 * or new reports; an open task with neither shows its latest real assistant
 * reply. At most
 * `PROJECT_TASK_TABLE_PROMPT_LIMIT` rows; tasks still open come first when
 * the table is cut. Empty when the project has no tasks.
 */
export function formatProjectTaskTable(
  rows: readonly ProjectTaskRow[],
  timeZone: string,
): string {
  if (rows.length === 0) return "";
  const open = rows.filter(
    (row) => row.locked || (row.stage !== "launched" && row.stage !== "cancelled"),
  );
  const ended = rows.filter((row) => !open.includes(row));
  const shown = [...open, ...ended].slice(0, PROJECT_TASK_TABLE_PROMPT_LIMIT);
  const cut =
    rows.length > shown.length
      ? `\n[${rows.length - shown.length} more ended tasks not shown. Call list_agents with scope "project" for all.]`
      : "";
  return [
    `Project tasks (live when this turn started):`,
    `| Task | State | Phase | Repo | PR | Asks and reports |`,
    `|---|---|---|---|---|---|`,
    ...shown.map((row) => formatRow(row, timeZone)),
  ].join("\n") + cut;
}
