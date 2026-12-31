import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

type ChatRowsParentId = Id<"sessions"> | Id<"sessionChats">;

export async function deleteQueuedMessages(
  ctx: MutationCtx,
  parentId: ChatRowsParentId,
): Promise<number> {
  const queued = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", parentId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of queued) await ctx.db.delete(row._id);
  return queued.length;
}

export async function deleteChatRows(
  ctx: MutationCtx,
  parentId: ChatRowsParentId,
  messageLimit?: number,
): Promise<{ deleted: number; done: boolean }> {
  let deleted = await deleteQueuedMessages(ctx, parentId);
  const messages =
    messageLimit === undefined
      ? await readAllPages((cursor) =>
          pagedReader(ctx.db)
            .query("messages")
            .withIndex("by_parent", (q) => q.eq("parentId", parentId))
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        )
      : await ctx.db
          .query("messages")
          .withIndex("by_parent", (q) => q.eq("parentId", parentId))
          .take(messageLimit);
  for (const row of messages) {
    if (row.foldedActivity) await ctx.db.delete(row.foldedActivity.id);
    await ctx.db.delete(row._id);
  }
  deleted += messages.length;
  if (messageLimit !== undefined && messages.length === messageLimit) {
    return { deleted, done: false };
  }
  const panels = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("chatUiPanels")
      .withIndex("by_parent", (q) => q.eq("parentId", parentId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of panels) await ctx.db.delete(row._id);
  deleted += panels.length;
  const renders = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("chatHtmlRenders")
      .withIndex("by_parent", (q) => q.eq("parentId", parentId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of renders) {
    if (await ctx.db.get(row.bodyId)) {
      await ctx.db.delete(row.bodyId);
      deleted++;
    }
    await ctx.db.delete(row._id);
  }
  deleted += renders.length;
  const envRequests = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("envVarRequests")
      .withIndex("by_parent", (q) => q.eq("parentId", parentId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of envRequests) await ctx.db.delete(row._id);
  deleted += envRequests.length;
  const proposals = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("sessionProposals")
      .withIndex("by_parent", (q) => q.eq("parentId", parentId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of proposals) await ctx.db.delete(row._id);
  deleted += proposals.length;
  const turns = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("turns")
      .withIndex("by_entity_open", (q) =>
        q.eq("entityId", parentId).eq("open", false),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of turns) await ctx.db.delete(row._id);
  deleted += turns.length;
  return { deleted, done: true };
}
