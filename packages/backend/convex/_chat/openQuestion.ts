import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";

/** The oldest question that still waits. Rows from before `answeredAt` can have an answer without it. */
export async function openQuestion(
  db: DatabaseReader,
  entityId: string,
): Promise<Doc<"pendingQuestions"> | null> {
  const unanswered = db
    .query("pendingQuestions")
    .withIndex("by_entity_answered_created", (q) =>
      q.eq("entityId", entityId).eq("answeredAt", undefined),
    );
  for await (const question of unanswered) {
    if (question.answer === undefined) return question;
  }
  return null;
}
