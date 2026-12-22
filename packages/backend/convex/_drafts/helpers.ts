import type { GenericDatabaseReader } from "convex/server";
import { getSessionWithAccess } from "../functions";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { Infer } from "convex/values";
import { type draftTarget } from "../validators";

type DraftTarget = Infer<typeof draftTarget>;

type ResolvedTarget = {
  repoId: Id<"githubRepos">;
  findExisting: () => Promise<Doc<"drafts"> | null>;
};

export async function resolveTarget(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  target: DraftTarget,
): Promise<ResolvedTarget> {
  const session = await getSessionWithAccess(db, target.sessionId, userId);
  const chatId = target.chatId;
  return {
    repoId: session.repoId,
    findExisting: async () =>
      await db
        .query("drafts")
        .withIndex("by_user_and_chat", (q) =>
          q.eq("userId", userId).eq("chatId", chatId),
        )
        .first(),
  };
}
