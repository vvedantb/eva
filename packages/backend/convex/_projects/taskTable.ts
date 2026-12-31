import { readTaskReportsInState } from "./reports";
import type { Infer } from "convex/values";
import { isAgentTranscriptMessage, projectTaskHref } from "@eva/shared";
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
import { findMainChat } from "../_sessionChats/helpers";
import { findCoordinatorSession } from "../_sessions/owner";
import type { WorkSession } from "../_sessions/record";
import { projectChatReview } from "../_sessions/review";
import {
  projectTaskFactsValidator,
  projectTaskRowValidator,
} from "../_validators/projectTasks";
import {
  listProjectTasks,
  loadProjectFactsContext,
  projectTaskFacts,
  sessionStageFacts,
  settledTaskFacts,
  taskLabel,
} from "./scheduler";

export async function loadProjectTaskFacts(
  db: DatabaseReader,
  project: Doc<"projects">,
  listed?: WorkSession[],
  openIds?: Promise<ReadonlySet<string>>,
): Promise<{
  byId: Map<string, ProjectTaskFacts>;
  coordinatorTurnOpen: boolean;
}> {
  const [sessions, context] = await Promise.all([
    listed ?? listProjectTasks(db, project._id),
    loadProjectFactsContext(db, project, Date.now()),
  ]);
  const facts = await Promise.all(
    sessions.map(async session => {
      const stage = projectTaskStage(sessionStageFacts(session));
      if (openIds && session.repoId === project.repoId && stage === "launched") {
        return settledTaskFacts(session, (await openIds).has(session._id));
      }
      return await projectTaskFacts(db, context, session);
    }),
  );
  return {
    byId: new Map(facts.map((fact) => [fact.id, fact])),
    coordinatorTurnOpen: context.coordinatorTurnOpen,
  };
}

export async function derivedProjectStage(
  db: DatabaseReader,
  project: Doc<"projects">,
): Promise<ProjectStage> {
  const [sessions, review] = await Promise.all([
    listProjectTasks(db, project._id),
    projectChatReview({ db }, project._id),
  ]);
  return projectStage(sessions.map(sessionStageFacts), {
    completedAt: project.completedAt,
    waitsOnPerson: review !== undefined,
  });
}

export const PROJECT_TASK_TABLE_PROMPT_LIMIT = 60;

const ROW_TEXT_MAX = 300;

export { projectTaskFactsValidator, projectTaskRowValidator };

export type ProjectTaskRow = Infer<typeof projectTaskRowValidator>;

export function clip(text: string): string {
  return text.length > ROW_TEXT_MAX ? `${text.slice(0, ROW_TEXT_MAX)}…` : text;
}

const ASSISTANT_ROWS_SCANNED_FOR_LATEST_REPLY = 20;

async function latestRealAssistantReply(
  db: DatabaseReader,
  session: WorkSession,
): Promise<string | undefined> {
  const chat = await findMainChat(db, session._id);
  if (!chat) return undefined;
  let scanned = 0;
  for await (const row of db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q.eq("parentId", chat._id).eq("role", "assistant"),
    )
    .order("desc")) {
    const text = row.content.trim();
    if (isAgentTranscriptMessage(row) && text !== "") return text;
    scanned += 1;
    if (scanned >= ASSISTANT_ROWS_SCANNED_FOR_LATEST_REPLY) break;
  }
  return undefined;
}

async function taskRow(
  db: DatabaseReader,
  session: WorkSession,
  facts: ProjectTaskFacts,
  coordinatorLastTurnAt: number,
  path: string | undefined,
): Promise<ProjectTaskRow> {
  const stage = projectTaskStage(facts);
  const [reports, repo] = await Promise.all([
    readTaskReportsInState(db, session._id, "open"),
    db.get(session.repoId),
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
    stage !== "launched";
  const latestReply = showLatestReply
    ? await latestRealAssistantReply(db, session)
    : undefined;
  return {
    locked: false,
    sessionId: session._id,
    numId: session.numId,
    title: session.title,
    path,
    workStatus: session.workStatus,
    stage,
    withCoordinator: facts.withCoordinator === true,
    phaseLabel: session.phaseLabel,
    repoId: session.repoId,
    repo: repo ? `${repo.owner}/${repo.name}` : undefined,
    prState: session.prState,
    prUrl: session.prUrl,
    needsYou: projectTaskNeedsYou(facts),
    waitingForCoordinator: projectTaskWaitsForCoordinator(facts),
    scheduledAt: taskScheduledAt(session),
    openAsk: ask ? clip(ask.text) : undefined,
    newReports,
    latestReply: latestReply === undefined ? undefined : clip(latestReply),
    coordinatorRetries: session.coordinatorRetries ?? 0,
  };
}

export async function loadProjectTaskRows(
  db: DatabaseReader,
  project: Doc<"projects">,
  userId: Id<"users"> | undefined,
): Promise<ProjectTaskRow[]> {
  const [sessions, context, coordinator, projectRepo] = await Promise.all([
    listProjectTasks(db, project._id),
    loadProjectFactsContext(db, project, Date.now()),
    findCoordinatorSession(db, project._id),
    db.get(project.repoId),
  ]);
  const coordinatorLastTurnAt = coordinator?.lastTurnFinishedAt ?? 0;
  return await Promise.all(
    sessions.map(async (session): Promise<ProjectTaskRow> => {
      if (userId !== undefined && !(await hasTaskAccess(db, session, userId))) {
        return { locked: true, sessionId: session._id };
      }
      const facts = await projectTaskFacts(db, context, session);
      const path =
        projectRepo && project.numId !== undefined && session.numId !== undefined
          ? projectTaskHref(projectRepo, project.numId, session.numId)
          : undefined;
      return await taskRow(db, session, facts, coordinatorLastTurnAt, path);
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
            ? "todo, handed to you (start_session or merge_session_into)"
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
  const ids = [row.sessionId, row.path].filter((id) => id !== undefined).join(", ");
  const pr = [row.prState ?? "no PR", row.prUrl].filter((part) => part !== undefined).join(" ");
  return `| ${taskLabel(row).replaceAll("|", "/")} (${ids}) | ${state} | ${row.phaseLabel ?? ""} | ${row.repo ?? ""} | ${pr} | ${notes} |`;
}

function isFinished(row: ProjectTaskRow): boolean {
  return (
    !row.locked &&
    row.stage === "launched" &&
    row.openAsk === undefined &&
    row.newReports.length === 0
  );
}

export function formatProjectTaskTable(
  rows: readonly ProjectTaskRow[],
  timeZone: string,
): string {
  if (rows.length === 0) return "";
  const open = rows.filter((row) => !isFinished(row));
  const shown = open.slice(0, PROJECT_TASK_TABLE_PROMPT_LIMIT);
  const finished = rows.length - open.length;
  const notes = [
    open.length > shown.length
      ? `[${open.length - shown.length} more open tasks not shown. Call list_agents with scope "project" for all.]`
      : "",
    finished > 0
      ? `[${finished} finished tasks (launched, nothing open) not shown. Call list_agents with scope "project" for them.]`
      : "",
  ].filter((note) => note !== "");
  const table =
    shown.length === 0
      ? [`Project tasks (live when this turn started): none open.`]
      : [
          `Project tasks (live when this turn started):`,
          `| Task | State | Phase | Repo | PR | Asks and reports |`,
          `|---|---|---|---|---|---|`,
          ...shown.map((row) => formatRow(row, timeZone)),
        ];
  return [...table, ...notes].join("\n");
}
