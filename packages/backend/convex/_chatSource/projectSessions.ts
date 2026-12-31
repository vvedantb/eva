import type { WithoutSystemFields } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";

type SourceTable = "docs" | "artifacts";

export function projectSources(db: DatabaseReader, projectId: Id<"projects">) {
  return db.query("projectSourceSessions").withIndex("by_project", q => q.eq("projectId", projectId)).unique();
}

export async function insertProject(db: DatabaseWriter, fields: WithoutSystemFields<Doc<"projects">>) {
  const projectId = await db.insert("projects", fields);
  await db.insert("projectSourceSessions", { projectId, docs: [], artifacts: [] });
  return projectId;
}

/** Candidates only. The reader checks live project membership, deletion, drafts and repo access. */
export async function rememberSource(
  db: DatabaseWriter,
  session: Pick<Doc<"sessions">, "_id" | "projectId">,
  table: SourceTable,
) {
  if (!session.projectId) return;
  const sources = await projectSources(db, session.projectId);
  if (!sources || sources[table].includes(session._id)) return;
  if (sources[table].length >= 2000) return db.delete(sources._id);
  await db.patch(sources._id, { [table]: [...sources[table], session._id] });
}

function firstSource(db: DatabaseReader, table: SourceTable, sessionId: Id<"sessions">) {
  return db.query(table).withIndex("by_source_session", q => q.eq("sourceSessionId", sessionId)).first();
}

export async function sourceSessionMoved(db: DatabaseWriter, before: Doc<"sessions">, after: Doc<"sessions">) {
  if (before.projectId === after.projectId) return;
  if (before.projectId) {
    const old = await projectSources(db, before.projectId);
    if (old && (old.docs.includes(before._id) || old.artifacts.includes(before._id))) {
      await db.patch(old._id, {
        docs: old.docs.filter(id => id !== before._id),
        artifacts: old.artifacts.filter(id => id !== before._id),
      });
    }
  }
  if (!after.projectId) return;
  const [doc, artifact] = await Promise.all([
    firstSource(db, "docs", after._id),
    firstSource(db, "artifacts", after._id),
  ]);
  if (doc) await rememberSource(db, after, "docs");
  if (artifact) await rememberSource(db, after, "artifacts");
}

export async function seedProjectSources(db: DatabaseWriter, projectId: Id<"projects">) {
  if (await projectSources(db, projectId)) return;
  const { page, isDone } = await db.query("sessions")
    .withIndex("by_project_deleted_pr", q => q.eq("projectId", projectId))
    .paginate({ numItems: 500, cursor: null, maximumBytesRead: 4_000_000 });
  if (!isDone) return;
  const sessionsWith = async (table: SourceTable) => {
    const rows = await Promise.all(page.map(task => firstSource(db, table, task._id)));
    return page.filter((_, i) => rows[i]).map(task => task._id);
  };
  const [docs, artifacts] = await Promise.all([sessionsWith("docs"), sessionsWith("artifacts")]);
  await db.insert("projectSourceSessions", { projectId, docs, artifacts });
}
