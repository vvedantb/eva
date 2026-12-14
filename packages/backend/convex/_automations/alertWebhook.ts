import { v } from "convex/values";
import { randomToken, sha256Hex } from "@vvedantb/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { authMutation, authQuery, hasRepoAccess } from "../functions";
import { resolvePublicConvexSiteUrl } from "../_env/publicConvexUrls";
import { automationTrigger } from "./systemAutomations";
import { triggerHasEvent } from "../_automationEvents/labels";

/** Route prefix in `http.ts`; `<automationId>/<secret>` follows it. */
export const AXIOM_ALERT_PATH_PREFIX = "/api/alerts/axiom/";

async function alertAutomation(
  db: DatabaseReader,
  userId: Id<"users">,
  id: Id<"automations">,
): Promise<Doc<"automations"> | null> {
  const automation = await db.get(id);
  if (automation === null || automation.deletedAt !== undefined) return null;
  if (!triggerHasEvent(automationTrigger(automation), "production_alert")) {
    return null;
  }
  if (!(await hasRepoAccess(db, automation.repoId, userId))) return null;
  return automation;
}

/** Whether a link exists yet, and whether the backend can build one. */
export const getAlertWebhook = authQuery({
  args: { id: v.id("automations") },
  returns: v.union(
    v.null(),
    v.object({ available: v.boolean(), hasLink: v.boolean() }),
  ),
  handler: async (ctx, { id }) => {
    const automation = await alertAutomation(ctx.db, ctx.userId, id);
    if (automation === null) return null;
    return {
      available: resolvePublicConvexSiteUrl(process.env) !== undefined,
      hasLink: automation.alertSecretHash !== undefined,
    };
  },
});

/**
 * Makes a new webhook link, with its secret inside, and returns it once.
 * Only the secret's hash is stored. The old link stops working at once, so
 * the Axiom notifier must be updated with the new one.
 */
export const rotateAlertSecret = authMutation({
  args: { id: v.id("automations") },
  returns: v.string(),
  handler: async (ctx, { id }) => {
    const automation = await alertAutomation(ctx.db, ctx.userId, id);
    if (automation === null) throw new Error("Automation not found");
    const siteUrl = resolvePublicConvexSiteUrl(process.env);
    if (siteUrl === undefined) throw new Error("Backend site URL is not set");
    const secret = randomToken(32, "base64url");
    await ctx.db.patch(id, {
      alertSecretHash: await sha256Hex(secret),
      updatedAt: Date.now(),
    });
    return `${siteUrl}${AXIOM_ALERT_PATH_PREFIX}${String(id)}/${secret}`;
  },
});
