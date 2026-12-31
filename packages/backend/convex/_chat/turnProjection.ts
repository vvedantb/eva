import { openActivity, type OpenActivity } from "./openActivity";
import type { DatabaseReader, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { findOpenTurn, type TurnEntityId } from "./turnStore";
import { openQuestion } from "./openQuestion";
import {
  findCoordinatorSession,
} from "../_sessions/owner";
import { coordinatorProjectId } from "../_sessions/record";

export async function openChatEntityIdsForRepo(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
): Promise<ReadonlySet<string>> {
  return idsOfTurns(db, await openActivity(db, { repoId }));
}

export async function awaitingAnswerEntityIdsForRepo(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
): Promise<ReadonlySet<string>> {
  const turns = await openActivity(db, { repoId, questionsOnly: true });
  return idsOfTurns(db, await askingTurns(db, turns));
}

/**
 * List consumers only display session flags, so coordinator projects are not
 * resolved: that would reread the full session for each running chat.
 */
export async function chatTurnFlagsForRepos(
  db: DatabaseReader,
  repoIds: Iterable<Id<"githubRepos">>,
): Promise<{
  openIds: ReadonlySet<string>;
  awaitingAnswerIds: ReadonlySet<string>;
}> {
  const turns = (
    await Promise.all(
      [...new Set(repoIds)].map((repoId) => openActivity(db, { repoId })),
    )
  ).flat();
  return sessionOnlyFlags(db, turns);
}

export async function chatTurnFlagsForSessions(
  db: DatabaseReader,
  sessionIds: ReadonlyArray<Id<"sessions">>,
): Promise<{
  openIds: ReadonlySet<string>;
  awaitingAnswerIds: ReadonlySet<string>;
}> {
  const turns = (
    await Promise.all(
      sessionIds.map((sessionId) => openActivity(db, { sessionId })),
    )
  ).flat();
  return sessionOnlyFlags(db, turns);
}

async function sessionOnlyFlags(db: DatabaseReader, turns: OpenActivity[]) {
  const asking = await askingTurns(db, turns);
  return { openIds: turnIds(turns), awaitingAnswerIds: turnIds(asking) };
}

function turnIds(turns: ReadonlyArray<OpenActivity>) {
  const ids = new Set<string>();
  for (const turn of turns) {
    ids.add(turn.entityId);
    if (turn.sessionId) ids.add(turn.sessionId);
  }
  return ids;
}

async function askingTurns(db: DatabaseReader, turns: ReadonlyArray<OpenActivity>) {
  const asking = await Promise.all(
    turns.filter((turn) => !turn.unasked).map(async (turn) =>
      (await openQuestion(db, String(turn.entityId))) ? turn : null,
    ),
  );
  return asking.filter((turn) => turn !== null);
}

async function idsOfTurns(
  db: DatabaseReader,
  turns: ReadonlyArray<OpenActivity>,
): Promise<ReadonlySet<string>> {
  const ids = turnIds(turns);
  const sessionIds = new Set(turns.flatMap((turn) => turn.sessionId ? [turn.sessionId] : []));
  const sessions = new Map(
    (await Promise.all([...sessionIds].map((id) => db.get(id))))
      .filter((session) => session !== null)
      .map((session) => [String(session._id), session]),
  );
  for (const session of sessions.values()) {
    const projectId = coordinatorProjectId(session);
    if (projectId) ids.add(String(projectId));
  }
  return ids;
}

export async function hasOpenChatTurn(
  db: DatabaseReader,
  entityId: Doc<"turns">["entityId"] | Id<"projects">,
): Promise<boolean> {
  const projectId = db.normalizeId("projects", entityId);
  const ownedSession = projectId ? await findCoordinatorSession(db, projectId) : null;
  const sessionId = ownedSession?._id ?? db.normalizeId("sessions", entityId);
  if (sessionId) {
    if ((await openActivity(db, { sessionId })).length > 0) return true;
  }
  const turnEntityId = projectId ? null : turnOwnerId(db, entityId);
  if (turnEntityId === null) return false;
  const turn = await db
    .query("turns")
    .withIndex("by_entity_open", (q) =>
      q.eq("entityId", turnEntityId).eq("open", true),
    )
    .first();
  return turn !== null;
}

function turnOwnerId(
  db: DatabaseReader,
  id: string,
): Doc<"turns">["entityId"] | null {
  return (
    db.normalizeId("sessionChats", id) ??
    db.normalizeId("sessions", id) ??
    db.normalizeId("automationRuns", id) ??
    db.normalizeId("docs", id) ??
    db.normalizeId("evaluationReports", id) ??
    db.normalizeId("prReviews", id)
  );
}

export async function openChatEntityIdsFor(
  db: DatabaseReader,
  entityId: Doc<"turns">["entityId"] | Id<"projects">,
): Promise<ReadonlySet<string>> {
  return new Set(
    (await hasOpenChatTurn(db, entityId)) ? [String(entityId)] : [],
  );
}

export function sessionIsExecuting(
  session: Pick<Doc<"sessions">, "_id">,
  openChatEntityIds: ReadonlySet<string>,
): boolean {
  return openChatEntityIds.has(String(session._id));
}

export async function openTurnWorkflowId(
  ctx: QueryCtx,
  entityId: TurnEntityId,
): Promise<string | undefined> {
  return (await findOpenTurn(ctx, entityId))?.workflowId;
}

export function taskIsExecuting(
  task: Pick<Doc<"sessions">, "_id">,
  openChatEntityIds: ReadonlySet<string>,
): boolean {
  return openChatEntityIds.has(String(task._id));
}

export function projectIsExecuting(
  project: Pick<Doc<"projects">, "_id">,
  openChatEntityIds: ReadonlySet<string>,
): boolean {
  return openChatEntityIds.has(String(project._id));
}
