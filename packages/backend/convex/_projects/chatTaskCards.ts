import { LIST_LIMIT, READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import {
  internalMutation,
  type DatabaseReader,
} from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { authQuery, getProjectWithAccess, normalizeIdOrThrow } from "../functions";
import { latestChatMessageId, resolveChatParent } from "../_chat/chatParent";

/**
 * The coordinator turn a tool call runs in: the newest message of the
 * project's chat, the same anchor rule as artifacts (`chatTurnAnchor`).
 */
export async function coordinatorTurnMessageId(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Id<"messages"> | undefined> {
  const parentId = await resolveChatParent(db, "project", projectId);
  return parentId ? await latestChatMessageId(db, parentId) : undefined;
}

const taskLinkKind = v.union(v.literal("started"), v.literal("messaged"));

/**
 * Links an open task to the coordinator turn that acted on it. `started`
 * (`start_task`, `retry_task`) shows a card; `messaged` (`send_chat_message`,
 * `merge_task_into`) joins the turn's "Messaged #N" line. Once per task and
 * turn; a start upgrades an earlier message in the same turn to a card.
 */
export const linkTaskToTurn = internalMutation({
  args: { projectId: v.string(), taskId: v.string(), kind: taskLinkKind },
  returns: v.null(),
  handler: async (ctx, args) => {
    const projectId = normalizeIdOrThrow(
      ctx.db,
      "projects",
      args.projectId,
      "Project",
    );
    const taskId = normalizeIdOrThrow(ctx.db, "agentTasks", args.taskId, "Task");
    const task = await ctx.db.get(taskId);
    if (task?.projectId !== projectId) return null;
    const messageId = await coordinatorTurnMessageId(ctx.db, projectId);
    if (messageId === undefined) return null;
    const links = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("projectChatTaskLinks")
        .withIndex("by_project_and_message", (q) =>
          q.eq("projectId", projectId).eq("messageId", messageId),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const existing = links.find((link) => link.taskId === taskId);
    if (existing !== undefined) {
      if (args.kind === "started" && existing.messaged === true) {
        await ctx.db.patch(existing._id, { messaged: undefined });
      }
      return null;
    }
    await ctx.db.insert("projectChatTaskLinks", {
      projectId,
      messageId,
      taskId,
      createdAt: Date.now(),
      messaged: args.kind === "messaged" ? true : undefined,
    });
    return null;
  },
});

/**
 * The project's task links, each anchored to its coordinator turn, oldest
 * first: tasks the coordinator created or started (`started`) and tasks it
 * only messaged (`messaged`). A task shows once per turn; a start wins over a
 * message. `projectChatTaskOutputs` (`@eva/shared`) turns them into cards and
 * lines.
 */
export const listChatTaskCards = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.array(
    v.object({
      key: v.string(),
      messageId: v.id("messages"),
      taskId: v.id("agentTasks"),
      createdAt: v.number(),
      kind: taskLinkKind,
    }),
  ),
  handler: async (ctx, args) => {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
    const [batches, links] = await Promise.all([
      ctx.db
        .query("projectTaskBatches")
        .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
        .take(LIST_LIMIT),
      ctx.db
        .query("projectChatTaskLinks")
        .withIndex("by_project_and_message", (q) =>
          q.eq("projectId", args.projectId),
        )
        .take(LIST_LIMIT),
    ]);
    type Card = {
      key: string;
      messageId: Id<"messages">;
      taskId: Id<"agentTasks">;
      createdAt: number;
      kind: "started" | "messaged";
    };
    const cards: Array<Omit<Card, "key">> = [
      ...batches.flatMap(({ messageId, taskIds, createdAt }) =>
        messageId === undefined
          ? []
          : taskIds.map((taskId): Omit<Card, "key"> => ({
              messageId,
              taskId,
              createdAt,
              kind: "started",
            })),
      ),
      ...links.map(({ messageId, taskId, createdAt, messaged }): Omit<Card, "key"> => ({
        messageId,
        taskId,
        createdAt,
        kind: messaged === true ? "messaged" : "started",
      })),
    ];
    const byKey = new Map<string, Card>();
    for (const card of cards.sort((a, b) => a.createdAt - b.createdAt)) {
      const key = `${card.messageId}:${card.taskId}`;
      const seen = byKey.get(key);
      if (seen === undefined) {
        byKey.set(key, { key, ...card });
      } else if (seen.kind === "messaged" && card.kind === "started") {
        byKey.set(key, { ...seen, kind: "started" });
      }
    }
    return [...byKey.values()];
  },
});
