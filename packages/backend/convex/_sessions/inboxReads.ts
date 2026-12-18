import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

export async function updateSessionInboxReads(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  inboxNested: true | undefined,
) {
  const rows = await readAllPages(cursor => pagedReader(ctx.db).query("chatReads")
    .withIndex("by_parent", q => q.eq("parentId", sessionId))
    .paginate({ cursor, numItems: READ_PAGE_SIZE }));
  await Promise.all(rows.filter(row => row.inboxNested !== inboxNested)
    .map(row => ctx.db.patch(row._id, { inboxNested })));
}
