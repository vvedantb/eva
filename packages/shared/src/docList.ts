import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";

type DocRow = FunctionReturnType<typeof api.docs.list>[number];

/**
 * Whether the Documents list shows this doc: people's own docs and the ones a
 * chat wrote. PR recaps and the docs Eva keeps for a project by itself (its
 * summary, the old planning interview) stay out; only those project docs have
 * no author.
 */
export function isListedDoc(doc: Pick<DocRow, "kind" | "source" | "createdBy">): boolean {
  if (doc.kind === "pr-recap") return false;
  return doc.source?.kind !== "project" || doc.createdBy !== undefined;
}
