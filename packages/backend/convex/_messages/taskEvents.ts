import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import type { ChatParentId } from "../_validators/tableFields";
import { taskActivityFieldValidator } from "../_validators/enums";
import { LIST_LIMIT } from "../_shared/readLimits";

export function isTaskEvent(row: Pick<Doc<"messages">, "taskEvent">): boolean {
  return row.taskEvent !== undefined;
}

export type ChatRowScope =
  | { kind: "all" }
  | { kind: "topLevel"; before?: number }
  | { kind: "role"; role: Doc<"messages">["role"] };

function scopedRows(
  db: DatabaseReader,
  parentId: ChatParentId,
  scope: ChatRowScope,
) {
  const rows = db.query("messages");
  switch (scope.kind) {
    case "all":
      return rows.withIndex("by_parent", (q) => q.eq("parentId", parentId));
    case "topLevel":
      return rows.withIndex("by_parent_and_reply_to", (q) => {
        const top = q.eq("parentId", parentId).eq("replyTo", undefined);
        return scope.before === undefined
          ? top
          : top.lt("_creationTime", scope.before);
      });
    case "role":
      return rows.withIndex("by_parent_and_role", (q) =>
        q.eq("parentId", parentId).eq("role", scope.role),
      );
  }
}

export async function newestChatRows(
  db: DatabaseReader,
  parentId: ChatParentId,
  count: number,
  scope: ChatRowScope = { kind: "all" },
): Promise<Doc<"messages">[]> {
  const found: Doc<"messages">[] = [];
  if (count <= 0) return found;
  for await (const row of scopedRows(db, parentId, scope).order("desc")) {
    if (isTaskEvent(row)) continue;
    found.push(row);
    if (found.length >= count) break;
  }
  return found;
}

export async function newestChatRow(
  db: DatabaseReader,
  parentId: ChatParentId,
  scope: ChatRowScope = { kind: "all" },
): Promise<Doc<"messages"> | null> {
  return (await newestChatRows(db, parentId, 1, scope))[0] ?? null;
}

export const taskEventRowValidator = v.object({
  _id: v.id("messages"),
  timestamp: v.number(),
  field: taskActivityFieldValidator,
  oldValue: v.optional(v.string()),
  newValue: v.optional(v.string()),
  actorName: v.optional(v.string()),
});

export type TaskEventRow = Infer<typeof taskEventRowValidator>;

const UNKNOWN_NAME = "Someone";

function firstName(user: Doc<"users"> | null): string {
  return (
    user?.firstName?.trim() ||
    user?.fullName?.trim().split(" ")[0] ||
    UNKNOWN_NAME
  );
}

async function valueName(
  db: DatabaseReader,
  field: TaskEventRow["field"],
  value: string | undefined,
): Promise<string | undefined> {
  if (value === undefined) return undefined;
  if (field === "assignee") {
    const id = db.normalizeId("users", value);
    return firstName(id ? await db.get(id) : null);
  }
  if (field === "project") {
    const id = db.normalizeId("projects", value);
    return (id ? await db.get(id) : null)?.title ?? "a removed project";
  }
  return value;
}

export async function readTaskEventRows(
  db: DatabaseReader,
  parentId: ChatParentId,
): Promise<TaskEventRow[]> {
  const rows = await db
    .query("messages")
    .withIndex("by_parent_and_task_event", (q) =>
      q.eq("parentId", parentId).gt("taskEvent.field", undefined),
    )
    .take(LIST_LIMIT);
  const described = await Promise.all(
    rows.map(async (row) => {
      const event = row.taskEvent;
      if (!event) return null;
      const [actor, oldValue, newValue] = await Promise.all([
        event.actorId ? db.get(event.actorId) : null,
        valueName(db, event.field, event.oldValue),
        valueName(db, event.field, event.newValue),
      ]);
      return {
        _id: row._id,
        timestamp: row.timestamp,
        field: event.field,
        ...(oldValue === undefined ? {} : { oldValue }),
        ...(newValue === undefined ? {} : { newValue }),
        ...(event.actorId ? { actorName: firstName(actor) } : {}),
      };
    }),
  );
  return described
    .filter((row): row is TaskEventRow => row !== null)
    .toSorted((a, b) => a.timestamp - b.timestamp);
}
