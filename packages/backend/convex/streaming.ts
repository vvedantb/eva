import { joinActivity } from "@eva/shared/liveActivity";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { hasSessionChatAccess, scopedListQuery, type ScopedListCtx } from "./functions";
import { storeActivity } from "./_messages/activityLog";
import { cancelledMessageOutcome } from "./_chat/cancelledMessage";
import {
  AUTOMATION_RUN_STREAM_PREFIX,
  PR_RECAP_STREAM_PREFIX,
} from "./_chat/agentStreamIds";
import {
  parseSandboxStartupEntityId,
  resolveSandboxOwnerForUser,
  type SandboxOwner,
} from "./_sandbox/owner";
import { findDocWithAccess } from "./_docs/access";
import { hashChunk, splitActivityPages, splitContent } from "./_streaming/activityChunks";
import {
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";

/**
 * Finalize an in-flight assistant message after the user hits stop.
 * Keeps whatever streamed text / tool timeline exists and marks the row
 * `stopped`, so the chat labels it; deletes the bubble when nothing was
 * produced (avoids leaving "Execution cancelled by user.").
 */
export async function finalizeCancelledAssistantMessage(
  ctx: MutationCtx,
  message: Doc<"messages">,
  streaming: StreamingActivity | null,
): Promise<void> {
  const outcome = cancelledMessageOutcome(message, streaming);
  if (outcome.kind === "skip") return;
  if (outcome.kind === "delete") {
    await ctx.db.delete(message._id);
    return;
  }
  const finishedAt = Date.now();
  await ctx.db.patch(message._id, {
    ...(outcome.content !== undefined ? { content: outcome.content } : {}),
    ...await storeActivity(ctx.db, message, outcome.activityLog, finishedAt),
    finishedAt,
    stopped: true,
  });
}

const activityStateValidator = v.union(
  v.object({
    currentActivity: v.string(),
    currentContent: v.string(),
    pendingQuestion: v.optional(v.string()),
  }),
  v.null(),
);

const setArgs = {
  entityId: v.string(),
  currentActivity: v.string(),
  currentContent: v.optional(v.string()),
  pendingQuestion: v.optional(v.string()),
};

export type StreamingActivity = {
  currentActivity: string;
  currentContent: string;
  pendingQuestion: string | undefined;
};

function findStreamingRow(db: QueryCtx["db"], entityId: string) {
  return db
    .query("streamingActivity")
    .withIndex("by_entity", (q) => q.eq("entityId", entityId))
    .first();
}

/**
 * The live output of an entity. The row's own `currentActivity` holds only the
 * steps after the last full chunk, so read the step list through here.
 */
export async function readStreamingActivity(
  ctx: Pick<QueryCtx, "db">,
  entityId: string,
): Promise<StreamingActivity | null> {
  const streaming = await findStreamingRow(ctx.db, entityId);
  if (!streaming) return null;
  const [chunks, currentContent] = await Promise.all([
    activityChunkRefs(ctx.db, streaming).then(refs => Promise.all(refs.map(chunk => ctx.db.get(chunk.id)))),
    readStreamContent(ctx.db, streaming),
  ]);
  return {
    currentActivity: joinActivity(
      chunks.flatMap((chunk) => (chunk ? [chunk.steps] : [])),
      streaming.currentActivity,
    ),
    currentContent,
    pendingQuestion: streaming.pendingQuestion,
  };
}

export async function readStreamContent(db: QueryCtx["db"], row: Doc<"streamingActivity">) {
  const prefix = await Promise.all((row.contentChunks ?? []).map(chunk => db.get(chunk.id)));
  return prefix.map(chunk => chunk?.steps ?? "").join("") + (row.currentContent ?? "");
}

type StoredChunks = NonNullable<Doc<"streamingActivity">["chunks"]>;

type ChunkPages = NonNullable<Doc<"streamingActivity">["chunkPages"]>;

async function activityChunkRefs(db: QueryCtx["db"], row: Doc<"streamingActivity">) {
  const pages = await Promise.all((row.chunkPages ?? []).map(page => db.get(page.id)));
  return [...pages.flatMap(page => page?.chunks ?? []), ...(row.chunks ?? [])];
}

async function storeActivityChunks(
  ctx: MutationCtx,
  entityId: string,
  existing: Doc<"streamingActivity"> | null,
  activity: ReturnType<typeof splitActivityPages>,
) {
  const previous = existing?.chunkPages ?? [];
  let recent = existing?.chunks ?? [];
  const pages: ChunkPages = [];
  const hashes = await Promise.all(activity.pages.map(part => hashChunk(part.join("\n"))));
  let changed = previous.length !== activity.pages.length;
  for (const [i, part] of activity.pages.entries()) {
    const hash = hashes[i];
    const page = previous[i];
    if (page?.hash === hash) {
      pages.push(page);
      continue;
    }
    changed = true;
    const refs = page ? (await ctx.db.get(page.id))?.chunks ?? [] : recent;
    if (!page) recent = [];
    const saved = await storeChunks(ctx, entityId, refs, part);
    const fields = { entityId, chunks: saved.chunks };
    if (page) await ctx.db.patch(page.id, fields);
    const id = page?.id ?? await ctx.db.insert("streamingChunkPages", fields);
    pages.push({ id, hash });
  }
  if (pages.length < previous.length) {
    const removed = previous.slice(pages.length);
    const rows = await Promise.all(removed.map(page => ctx.db.get(page.id)));
    recent = [...rows.flatMap(row => row?.chunks ?? []), ...recent];
    for (const page of removed) await ctx.db.delete(page.id);
  }
  const tail = await storeChunks(ctx, entityId, recent, activity.chunks);
  return { pages, chunks: tail.chunks, changed: changed || tail.changed };
}

async function storeChunks(
  ctx: MutationCtx,
  entityId: string,
  stored: StoredChunks,
  chunks: readonly string[],
): Promise<{ chunks: StoredChunks; changed: boolean }> {
  const hashes = await Promise.all(chunks.map(hashChunk));
  const next: StoredChunks = [];
  let changed = stored.length !== chunks.length;
  for (const [index, steps] of chunks.entries()) {
    const hash = hashes[index];
    const existing = stored[index];
    if (existing?.hash === hash) {
      next.push(existing);
      continue;
    }
    changed = true;
    if (existing) await ctx.db.replace(existing.id, { entityId, steps });
    const id =
      existing?.id ??
      (await ctx.db.insert("streamingActivityChunks", { entityId, steps }));
    next.push({ id, hash });
  }
  for (const extra of stored.slice(chunks.length)) {
    await ctx.db.delete(extra.id);
  }
  return { chunks: next, changed };
}

/**
 * Stores the live output of an entity. Every beat sends the whole turn so far,
 * and only the chunks and fields that differ are written. A beat that changes
 * nothing writes nothing: the turn lease, not this row, says an agent is alive.
 */
export async function upsertStreamingActivity(
  ctx: MutationCtx,
  args: {
    entityId: string;
    currentActivity: string;
    currentContent?: string;
    pendingQuestion?: string;
  },
): Promise<void> {
  const existing = await findStreamingRow(ctx.db, args.entityId);
  const activity = splitActivityPages(args.currentActivity);
  const stored = await storeActivityChunks(ctx, args.entityId, existing, activity);
  const content = splitContent(args.currentContent ?? "", stored.chunks.length > 0 || stored.pages.length > 0);
  const text = await storeChunks(ctx, args.entityId, existing?.contentChunks ?? [], content.chunks);
  const next = {
    entityId: args.entityId,
    currentActivity: activity.tail,
    currentContent: content.tail,
    contentChunks: text.chunks.length > 0 ? text.chunks : undefined,
    pendingQuestion: args.pendingQuestion,
    lastUpdatedAt: Date.now(),
    chunks: stored.chunks.length > 0 ? stored.chunks : undefined,
    chunkPages: stored.pages.length > 0 ? stored.pages : undefined,
  };
  if (!existing) {
    await ctx.db.insert("streamingActivity", next);
    return;
  }
  const changed =
    stored.changed ||
    text.changed ||
    existing.currentActivity !== next.currentActivity ||
    (existing.currentContent ?? "") !== next.currentContent ||
    (existing.pendingQuestion ?? "") !== (next.pendingQuestion ?? "");
  if (changed) await ctx.db.replace(existing._id, next);
}

export async function clearStreamingActivity(
  ctx: MutationCtx,
  entityId: string,
): Promise<void> {
  const streamingRows = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("streamingActivity")
      .withIndex("by_entity", (q) => q.eq("entityId", entityId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const streaming of streamingRows) {
    const refs = await activityChunkRefs(ctx.db, streaming);
    for (const page of streaming.chunkPages ?? []) await ctx.db.delete(page.id);
    for (const chunk of [...refs, ...(streaming.contentChunks ?? [])]) {
      await ctx.db.delete(chunk.id);
    }
    await ctx.db.delete(streaming._id);
  }
}

type StreamOwner =
  | { kind: "sandboxOwner"; owner: SandboxOwner }
  | { kind: "sessionChat"; chatId: Id<"sessionChats"> }
  | { kind: "doc"; docId: Id<"docs"> }
  | { kind: "report"; reportId: Id<"evaluationReports"> }
  | { kind: "automationRun"; runId: Id<"automationRuns"> };

function parseStreamOwner(
  db: QueryCtx["db"],
  entityId: string,
): StreamOwner | null {
  const startup = parseSandboxStartupEntityId(db, entityId);
  if (startup) return { kind: "sandboxOwner", owner: startup };
  const after = (prefix: string) =>
    entityId.startsWith(prefix) ? entityId.slice(prefix.length) : null;

  const automationRun = after(AUTOMATION_RUN_STREAM_PREFIX);
  if (automationRun !== null) {
    const runId = db.normalizeId("automationRuns", automationRun);
    return runId ? { kind: "automationRun", runId } : null;
  }
  const recap = after(PR_RECAP_STREAM_PREFIX);
  if (recap !== null) {
    const docId = db.normalizeId("docs", recap);
    return docId ? { kind: "doc", docId } : null;
  }

  const chatId = db.normalizeId("sessionChats", entityId);
  if (chatId) return { kind: "sessionChat", chatId };
  const sessionId = db.normalizeId("sessions", entityId);
  if (sessionId) {
    return { kind: "sandboxOwner", owner: { kind: "session", sessionId } };
  }
  const docId = db.normalizeId("docs", entityId);
  if (docId) return { kind: "doc", docId };
  const reportId = db.normalizeId("evaluationReports", entityId);
  if (reportId) return { kind: "report", reportId };
  return null;
}

async function canReadStream(
  { db, userId, canAccessRepo }: ScopedListCtx,
  entityId: string,
): Promise<boolean> {
  const owner = parseStreamOwner(db, entityId);
  if (!owner) return false;
  switch (owner.kind) {
    case "sandboxOwner":
      return (
        (await resolveSandboxOwnerForUser(db, userId, owner.owner)) !== null
      );
    case "sessionChat": {
      const chat = await db.get(owner.chatId);
      return chat !== null && (await hasSessionChatAccess(db, chat, userId, canAccessRepo));
    }
    case "doc":
      return (await findDocWithAccess(db, owner.docId, userId)) !== null;
    case "report": {
      const report = await db.get(owner.reportId);
      const doc = report ? await db.get(report.docId) : null;
      return doc !== null && (await canAccessRepo(doc.repoId));
    }
    case "automationRun": {
      const run = await db.get(owner.runId);
      return run !== null && (await canAccessRepo(run.repoId));
    }
  }
}

/**
 * The whole live output of an entity in one read. Any id the caller cannot
 * read, including one no surface streams under, reads as null. A screen that
 * stays open subscribes through `live` and `steps` instead: this one sends the
 * whole turn again on every change.
 */
export const get = scopedListQuery({
  args: { entityId: v.string() },
  returns: activityStateValidator,
  handler: async (ctx, args) =>
    (await canReadStream(ctx, args.entityId))
      ? readStreamingActivity(ctx, args.entityId)
      : null,
});

/** Finished pages keep their own subscriptions across updates to the live tail. */
export const live = scopedListQuery({
  args: { entityId: v.string() },
  returns: v.union(
    v.object({
      tail: v.string(),
      currentContent: v.string(),
      pendingQuestion: v.optional(v.string()),
      pageIds: v.array(v.id("streamingChunkPages")),
      chunkIds: v.array(v.id("streamingActivityChunks")),
      contentChunkIds: v.array(v.id("streamingActivityChunks")),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    if (!(await canReadStream(ctx, args.entityId))) return null;
    const streaming = await findStreamingRow(ctx.db, args.entityId);
    if (!streaming) return null;
    return {
      tail: streaming.currentActivity,
      currentContent: streaming.currentContent ?? "",
      contentChunkIds: (streaming.contentChunks ?? []).map(chunk => chunk.id),
      pendingQuestion: streaming.pendingQuestion,
      pageIds: (streaming.chunkPages ?? []).map(page => page.id),
      chunkIds: (streaming.chunks ?? []).map(chunk => chunk.id),
    };
  },
});

/** A completed page only names chunks so a promotion can reuse their subscriptions. */
export const pageChunks = scopedListQuery({
  args: { pageId: v.id("streamingChunkPages") },
  returns: v.union(v.array(v.id("streamingActivityChunks")), v.null()),
  handler: async (ctx, { pageId }) => {
    const page = await ctx.db.get(pageId);
    if (!page || !(await canReadStream(ctx, page.entityId))) return null;
    return page.chunks.map(chunk => chunk.id);
  },
});

/** One chunk of steps or response text, or null when gone or inaccessible. */
export const steps = scopedListQuery({
  args: { chunkId: v.id("streamingActivityChunks") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const chunk = await ctx.db.get(args.chunkId);
    if (!chunk || !(await canReadStream(ctx, chunk.entityId))) {
      return null;
    }
    return chunk.steps;
  },
});

export const internalGet = internalQuery({
  args: { entityId: v.string() },
  returns: activityStateValidator,
  handler: async (ctx, args) => readStreamingActivity(ctx, args.entityId),
});

export const internalSet = internalMutation({
  args: setArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    await upsertStreamingActivity(ctx, args);
    return null;
  },
});
