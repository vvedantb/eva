import { v } from "convex/values";
import { internal } from "../_generated/api";
import { authQuery, authMutation, hasRepoAccess } from "../functions";
import { allocateNumId, filterActiveEntities } from "../numId";
import { safeDeleteCron, safeReplaceCron } from "../cronManager";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  automationCronspec,
  getSystemAutomation,
  SYSTEM_AUTOMATIONS,
} from "./systemAutomations";
import { automationTriggerValidator } from "../validators";

const systemAutomationEntry = v.object({
  key: v.string(),
  title: v.string(),
  blurb: v.string(),
  cronSchedule: v.string(),
  trigger: automationTriggerValidator,
  readOnly: v.boolean(),
  installed: v.boolean(),
  enabled: v.boolean(),
  sendEmail: v.boolean(),
  numId: v.union(v.number(), v.null()),
});

async function findInstall(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  key: string,
): Promise<Doc<"automations"> | null> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("automations")
      .withIndex("by_repo", (q) => q.eq("repoId", repoId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  const matches = rows.filter((row) => row.systemKey === key);
  return (
    filterActiveEntities(matches)[0] ??
    matches.find((row) => row.deletedAt !== undefined) ??
    null
  );
}

/** Lists the hardcoded system automations with this repo's install state. */
export const listSystemAutomations = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(systemAutomationEntry),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return [];
    }
    const rows = filterActiveEntities(
      await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("automations")
          .withIndex("by_repo", (q) => q.eq("repoId", args.repoId))
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      ),
    );

    return SYSTEM_AUTOMATIONS.map((entry) => {
      const install = rows.find((row) => row.systemKey === entry.key);
      return {
        key: entry.key,
        title: entry.title,
        blurb: entry.blurb,
        cronSchedule: install?.cronSchedule || entry.defaultCronSchedule,
        trigger:
          entry.trigger.kind === "event" && install?.trigger?.kind === "event"
            ? { ...entry.trigger, label: install.trigger.label }
            : entry.trigger,
        readOnly: entry.readOnly,
        installed: install !== undefined,
        enabled: install?.enabled === true,
        sendEmail: install?.sendEmail === true,
        numId: install?.numId ?? null,
      };
    });
  },
});

async function authorizeInstall(
  db: DatabaseWriter,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
  key: string,
) {
  if (!(await hasRepoAccess(db, repoId, userId))) {
    throw new Error("Not authorized");
  }
  const entry = getSystemAutomation(key);
  if (!entry) throw new Error("Unknown system automation");
  return entry;
}

/**
 * Installs a system automation into a repo: creates the install row (or revives
 * a previously uninstalled one, keeping its run history and its schedule),
 * switches it on and registers its cron like any other automation.
 */
export const installSystemAutomation = authMutation({
  args: { repoId: v.id("githubRepos"), key: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const entry = await authorizeInstall(
      ctx.db,
      ctx.userId,
      args.repoId,
      args.key,
    );
    const now = Date.now();
    const existing = await findInstall(ctx.db, args.repoId, args.key);

    const id =
      existing?._id ??
      (await ctx.db.insert("automations", {
        repoId: args.repoId,
        systemKey: entry.key,
        title: entry.title,
        description: "",
        cronSchedule: entry.defaultCronSchedule,
        enabled: true,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
        numId: await allocateNumId(ctx.db, args.repoId, "automations"),
      }));
    const cronSchedule = existing?.cronSchedule || entry.defaultCronSchedule;

    const revived = await ctx.db.get(id);
    if (!revived) throw new Error("Automation not found");
    await ctx.db.patch(id, {
      deletedAt: undefined,
      enabled: true,
      cronSchedule,
      updatedAt: now,
      cronJobId: await safeReplaceCron(ctx, {
        name: `automation-${String(id)}`,
        cronspec: automationCronspec({ ...revived, enabled: true, cronSchedule }),
        handler: internal.automations.triggerAutomation,
        args: { automationId: id },
      }),
    });
    return null;
  },
});

/**
 * Uninstalls a system automation from a repo: unregisters its cron and
 * soft-deletes the install row, so it drops out of the sidebar. Reinstalling
 * later brings the same row back — runs, schedule and all.
 */
export const uninstallSystemAutomation = authMutation({
  args: { repoId: v.id("githubRepos"), key: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await authorizeInstall(ctx.db, ctx.userId, args.repoId, args.key);
    const install = await findInstall(ctx.db, args.repoId, args.key);
    if (!install || install.deletedAt !== undefined) return null;

    await safeDeleteCron(ctx, `automation-${String(install._id)}`);

    const now = Date.now();
    await ctx.db.patch(install._id, {
      enabled: false,
      cronJobId: undefined,
      deletedAt: now,
      updatedAt: now,
    });
    return null;
  },
});
