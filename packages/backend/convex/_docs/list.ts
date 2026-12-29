import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseWriter } from "../_generated/server";

const DOC_LIST_PREVIEW_MAX = 280;

export function docListPreview(doc: {
  description?: string;
  content: string;
}): string | null {
  const source = doc.description?.trim() ? doc.description : doc.content;
  const cleaned = source
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length === 0) return null;
  if (cleaned.length <= DOC_LIST_PREVIEW_MAX) return cleaned;
  return `${cleaned.slice(0, DOC_LIST_PREVIEW_MAX - 1)}…`;
}

export function toDocListItem(doc: Doc<"docs">) {
  return {
    _id: doc._id,
    _creationTime: doc._creationTime,
    numId: doc.numId,
    deletedAt: doc.deletedAt,
    repoId: doc.repoId,
    kind: doc.kind,
    sessionId: doc.sessionId,
    title: doc.title,
    contentPreview: docListPreview(doc),
    hasContent: doc.content.trim().length > 0,
    prUrl: doc.prUrl,
    prNumber: doc.prNumber,
    headSha: doc.headSha,
    prRecapStatus: doc.prRecapStatus,
    prRecapOrigin: doc.prRecapOrigin,
    prRecapError: doc.prRecapError,
    description: doc.description,
    createdBy: doc.createdBy,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function documentEntry(doc: Doc<"docs">) {
  const { sourceKind, sourceSessionId, sourceProjectId } = doc;
  return { documentCreatedAt: doc._creationTime, item: toDocListItem(doc), sourceKind, sourceSessionId, sourceProjectId };
}

export async function syncDocumentEntry(db: DatabaseWriter, doc: Doc<"docs">) {
  const { listEntryId } = doc;
  if (doc.kind === "pr-recap" || doc.deletedAt !== undefined) {
    if (listEntryId) {
      await db.delete(listEntryId);
      await db.patch(doc._id, { listEntryId: undefined });
    }
    return;
  }
  const entry = documentEntry(doc);
  if (listEntryId) await db.replace(listEntryId, entry);
  else await db.patch(doc._id, { listEntryId: await db.insert("documentListEntries", entry) });
}

export async function refreshDocumentEntry(db: DatabaseWriter, docId: Id<"docs">) {
  const doc = await db.get(docId);
  if (doc) await syncDocumentEntry(db, doc);
}
