import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { hasRepoAccess } from "../functions";
import { hasCodebaseRepoAccess } from "../_githubRepos/helpers";

export async function canAccessDoc(
  db: GenericDatabaseReader<DataModel>,
  doc: Pick<Doc<"docs">, "repoId" | "kind">,
  userId: Id<"users">,
): Promise<boolean> {
  if (doc.kind === "pr-recap") {
    return hasCodebaseRepoAccess(db, doc.repoId, userId);
  }
  return hasRepoAccess(db, doc.repoId, userId);
}

export async function findDocWithAccess(
  db: GenericDatabaseReader<DataModel>,
  docId: Id<"docs">,
  userId: Id<"users">,
): Promise<Doc<"docs"> | null> {
  const doc = await db.get(docId);
  if (!doc || !(await canAccessDoc(db, doc, userId))) return null;
  return doc;
}

export async function getDocWithAccess(
  db: GenericDatabaseReader<DataModel>,
  docId: Id<"docs">,
  userId: Id<"users">,
): Promise<Doc<"docs">> {
  const doc = await db.get(docId);
  if (!doc) throw new Error("Doc not found");
  if (!(await hasRepoAccess(db, doc.repoId, userId))) {
    throw new Error("Not authorized");
  }
  return doc;
}
