import type { DatabaseReader, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { findOpenTurn, type TurnEntityId } from "./turnStore";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  SMALL_SET_LIMIT,
  pagedReader,
  readAllPages,
} from "../_shared/readLimits";
import {
  sessionWorkEntityId,
  findOwnedSession,
} from "../_sessions/owner";

export async function openChatEntityIdsForRepo(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
): Promise<ReadonlySet<string>> {
  return idsOfTurns(db, await openChatTurnsForRepo(db, repoId));
}

export async function awaitingAnswerEntityIdsForRepo(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
): Promise<ReadonlySet<string>> {
  return awaitingAnswerIdsOf(db, await openChatTurnsForRepo(db, repoId));
}

export async function chatTurnFlagsForRepos(
  db: DatabaseReader,
  repoIds: Iterable<Id<"githubRepos">>,
): Promise<{
  openIds: ReadonlySet<string>;
  awaitingAnswerIds: ReadonlySet<string>;
}> {
  const turns = (
    await Promise.all(
      [...new Set(repoIds)].map((repoId) => openChatTurnsForRepo(db, repoId)),
    )
  ).flat();
  return {
    openIds: await idsOfTurns(db, turns),
    awaitingAnswerIds: await awaitingAnswerIdsOf(db, turns),
  };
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
      sessionIds.map((sessionId) =>
        db
          .query("turns")
          .withIndex("by_session_open", (q) =>
            q.eq("sessionId", sessionId).eq("open", true),
          )
          .take(SMALL_SET_LIMIT),
      ),
    )
  ).flat();
  const [openIds, awaitingAnswerIds] = await Promise.all([
    idsOfTurns(db, turns),
    awaitingAnswerIdsOf(db, turns),
  ]);
  return { openIds, awaitingAnswerIds };
}

async function awaitingAnswerIdsOf(
  db: DatabaseReader,
  turns: ReadonlyArray<Doc<"turns">>,
): Promise<ReadonlySet<string>> {
  const asking = await Promise.all(
    turns.map(async (turn) => {
      const rows = await readAllPages((cursor) =>
        pagedReader(db)
          .query("pendingQuestions")
          .withIndex("by_entity", (q) =>
            q.eq("entityId", String(turn.entityId)),
          )
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      return rows.some((row) => row.answer === undefined) ? turn : null;
    }),
  );
  return idsOfTurns(
    db,
    asking.filter((turn) => turn !== null),
  );
}

async function openChatTurnsForRepo(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
): Promise<Doc<"turns">[]> {
  const turns = await db.query("turns")
    .withIndex("by_repo_open", q => q.eq("repoId", repoId).eq("open", true))
    .take(LIST_LIMIT);
  if (turns.length < LIST_LIMIT) return turns;
  return await readAllPages(cursor => pagedReader(db).query("turns")
    .withIndex("by_repo_open", q => q.eq("repoId", repoId).eq("open", true))
    .paginate({ cursor, numItems: READ_PAGE_SIZE }));
}

async function idsOfTurns(
  db: DatabaseReader,
  turns: ReadonlyArray<Doc<"turns">>,
): Promise<ReadonlySet<string>> {
  const ids = new Set<string>();
  const sessionIds = new Set<Id<"sessions">>();
  for (const turn of turns) {
    ids.add(String(turn.entityId));
    if (turn.sessionId !== undefined) {
      ids.add(String(turn.sessionId));
      sessionIds.add(turn.sessionId);
    }
  }
  const sessions = new Map(
    (await Promise.all([...sessionIds].map((id) => db.get(id))))
      .filter((session) => session !== null)
      .map((session) => [String(session._id), session]),
  );
  const ownedTurns = turns.filter((turn) => {
    const session = sessions.get(String(turn.sessionId));
    return session !== undefined && sessionWorkEntityId(session) !== undefined;
  });
  ownedTurns.forEach((turn) => {
    const session = sessions.get(String(turn.sessionId));
    if (!session) return;
    const ownerId = sessionWorkEntityId(session);
    if (ownerId) ids.add(String(ownerId));
  });
  return ids;
}

export async function hasOpenChatTurn(
  db: DatabaseReader,
  entityId: Doc<"turns">["entityId"] | Id<"agentTasks"> | Id<"projects">,
): Promise<boolean> {
  const taskId = db.normalizeId("agentTasks", entityId);
  const projectId = db.normalizeId("projects", entityId);
  const ownedSession = taskId
    ? await findOwnedSession(db, { kind: "task", taskId })
    : projectId
      ? await findOwnedSession(db, { kind: "project", projectId })
      : null;
  const sessionId = ownedSession?._id ?? db.normalizeId("sessions", entityId);
  if (sessionId) {
    const chatTurn = await db
      .query("turns")
      .withIndex("by_session_open", (q) =>
        q.eq("sessionId", sessionId).eq("open", true),
      )
      .first();
    if (chatTurn !== null) return true;
  }
  const turnEntityId = taskId || projectId ? null : turnOwnerId(db, entityId);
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
    db.normalizeId("evaluationReports", id)
  );
}

export async function openChatEntityIdsFor(
  db: DatabaseReader,
  entityId: Doc<"turns">["entityId"] | Id<"agentTasks"> | Id<"projects">,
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
  task: Pick<Doc<"agentTasks">, "_id">,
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
