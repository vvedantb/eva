import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { reasoningLevelValidator, taskStatusValidator } from "../validators";
import { sessionFields } from "../_validators/tableFields";

export const runTraitFields = {
  reasoningLevel: v.optional(reasoningLevelValidator),
  thinkingEnabled: v.optional(v.boolean()),
  use1mContext: v.optional(v.boolean()),
  fastMode: v.optional(v.boolean()),
};

export function normalizeTaskTags(
  tags: string[] | undefined,
): string[] | undefined {
  if (tags === undefined) {
    return undefined;
  }
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const rawTag of tags) {
    const tag = rawTag.trim();
    if (!tag || seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    normalized.push(tag);
  }
  return normalized;
}

export function buildTaskNotificationMessage(
  task: {
    projectId?: Id<"projects">;
    description?: string;
    numId?: number;
  },
): string {
  const scopeLabel = task.projectId ? "Project task" : "Session";
  const taskNumberLabel =
    task.numId === undefined ? "" : `#${task.numId}. `;
  const description = task.description?.trim();
  const summary =
    description && description.length > 180
      ? `${description.slice(0, 177)}...`
      : description;
  const message = `${scopeLabel}. ${taskNumberLabel}Status changed to done.`;
  return summary ? `${message} ${summary}` : message;
}

/** A work session as clients read it: its row, with `workStatus` always set. */
export const workSessionValidator = v.object({
  _id: v.id("sessions"),
  _creationTime: v.number(),
  ...sessionFields,
  workStatus: taskStatusValidator,
});
