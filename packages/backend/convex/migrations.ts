import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { storeActivity } from "./_messages/activityLog";

export {
  deleteRepoStep,
  deleteNonEvalucomRepos,
  deleteEvalucomRepos,
} from "./_migrations/deleteRepos";
export { migrateRepoSkillsToGithubMetadata } from "./_migrations/repoSkills";
export { removeSnapshotWarmupFields } from "./_migrations/removeSnapshotWarmupFields";
export { removeSessionStartupRequestedAt } from "./_migrations/removeSessionStartupRequestedAt";
export { removeProjectIdField } from "./_migrations/removeProjectIdField";
export {
  backfillNumIds,
  backfillNumIdsForEntityType,
} from "./_migrations/backfillNumIds";
export { backfillQueuedMessageOrder } from "./_migrations/backfillQueuedMessageOrder";
export { backfillEvaPrRecapOrigin } from "./_migrations/backfillEvaPrRecapOrigin";
export { excludeConvexUrlFromSandbox } from "./_migrations/excludeConvexUrlFromSandbox";
export { backfillExperimentalFlags } from "./_migrations/backfillExperimentalFlags";
export { moveProjectsOffSeededTeam } from "./_migrations/projectPersonalAccounts";
export { backfillTaskFailures } from "./_migrations/taskFailures";
export { backfillInboxEmails, backfillInboxProjects, backfillInboxScopes, refreshInboxScope } from "./_migrations/inbox";

/** One bounded page for chats still open at rollout. Cold history stays inline. */
export const foldRecentActivity = internalMutation({
  args: {},
  returns: v.object({ scanned: v.number(), folded: v.number() }),
  handler: async ({ db }) => {
    const { page } = await db.query("messages").order("desc").paginate({
      cursor: null,
      numItems: 250,
      maximumBytesRead: 4_000_000,
    });
    let folded = 0;
    for (const message of page) {
      if (message.role !== "assistant" || !message.finishedAt || message.foldedActivity) continue;
      const patch = await storeActivity(db, message, message.activityLog);
      if (!patch.foldedActivity) continue;
      await db.patch(message._id, patch);
      folded++;
    }
    return { scanned: page.length, folded };
  },
});
