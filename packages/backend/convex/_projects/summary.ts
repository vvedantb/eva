import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { authQuery, hasRepoAccess } from "../functions";
import { allocateNumId, entityVisible, isEntityDeleted } from "../numId";
import { prosemirrorSync } from "../prosemirrorSync";
import { markdownToDocJson } from "../_docEditor/markdown";
import { replaceDocBody } from "../_docs/body";
import { refreshDocumentEntry } from "../_docs/list";
import { docValidator } from "../docs";

export async function upsertProjectSummary(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  markdown: string,
): Promise<Id<"docs">> {
  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");
  const existing = project.summaryDocId
    ? await ctx.db.get(project.summaryDocId)
    : null;
  if (existing && !isEntityDeleted(existing)) {
    await replaceDocBody(ctx, existing._id, markdown);
    return existing._id;
  }
  const docId = await insertProjectDoc(
    ctx,
    project,
    `${project.title} summary`,
    markdown,
  );
  await ctx.db.patch(projectId, { summaryDocId: docId });
  return docId;
}

export async function insertProjectDoc(
  ctx: MutationCtx,
  project: Pick<Doc<"projects">, "_id" | "repoId">,
  title: string,
  markdown: string,
): Promise<Id<"docs">> {
  const now = Date.now();
  const docId = await ctx.db.insert("docs", {
    repoId: project.repoId,
    sourceKind: "project",
    sourceProjectId: project._id,
    title,
    content: markdown,
    contentUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
    numId: await allocateNumId(ctx.db, project.repoId, "docs"),
  });
  await prosemirrorSync.create(ctx, docId, markdownToDocJson(markdown));
  await refreshDocumentEntry(ctx.db, docId);
  return docId;
}

/** A project's summary doc, or null before the coordinator writes one or without access. */
export const getSummaryDoc = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.union(docValidator, v.null()),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project?.summaryDocId) return null;
    if (!(await hasRepoAccess(ctx.db, project.repoId, ctx.userId))) return null;
    return entityVisible(await ctx.db.get(project.summaryDocId));
  },
});
