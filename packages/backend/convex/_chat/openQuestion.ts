import type { DatabaseReader } from "../_generated/server";

export function openQuestion(db: DatabaseReader, entityId: string) {
  return db.query("pendingQuestions")
    .withIndex("by_entity_answered_created", q =>
      q.eq("entityId", entityId).eq("answeredAt", undefined),
    )
    .filter(q => q.eq(q.field("answer"), undefined))
    .first();
}
