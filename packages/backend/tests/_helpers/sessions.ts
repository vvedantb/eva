import type { GenericDatabaseWriter, WithoutSystemFields } from "convex/server";
import type { DataModel, Doc, Id } from "../../convex/_generated/dataModel";

type SessionFields = Omit<WithoutSystemFields<Doc<"sessions">>, "owner">;

/** Inserts a standalone work session in the B14 shape: the row holds its record (In progress, origin session). */
export async function insertStandaloneSession(
  db: Pick<GenericDatabaseWriter<DataModel>, "insert">,
  fields: SessionFields,
): Promise<Id<"sessions">> {
  return await db.insert("sessions", {
    workStatus: "in_progress",
    origin: "session",
    ...fields,
  });
}

/** Inserts a project work session (no sandbox yet unless `fields` give one). */
export async function insertProjectSession(
  db: Pick<GenericDatabaseWriter<DataModel>, "insert">,
  fields: SessionFields & { projectId: Id<"projects"> },
): Promise<Id<"sessions">> {
  return await db.insert("sessions", {
    workStatus: "todo",
    status: "closed",
    ...fields,
  });
}

/** Inserts a project's coordinator session (`coordinatorOf`, no owner). */
export async function insertCoordinatorSession(
  db: Pick<GenericDatabaseWriter<DataModel>, "insert">,
  fields: Omit<SessionFields, "coordinatorOf"> & { projectId: Id<"projects"> },
): Promise<Id<"sessions">> {
  const { projectId, ...rest } = fields;
  return await db.insert("sessions", { ...rest, coordinatorOf: projectId });
}
