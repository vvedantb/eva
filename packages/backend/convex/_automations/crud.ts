import { invalidateInboxScope } from "../_inboxScope";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import {
  aiModelValidator,
  automationFields,
  automationTriggerValidator,
  reasoningLevelValidator,
} from "../validators";
import { authQuery, authMutation, hasRepoAccess } from "../functions";
import { allocateNumId, entityVisible } from "../numId";
import { safeDeleteCron, safeReplaceCron } from "../cronManager";
import type { Doc } from "../_generated/dataModel";
import {
  getAutomationWithAccess,
  listAutomationsForRepo,
  resolveAutomationRepoId,
} from "./helpers";
import { resolveCanonicalRepoId } from "../_githubRepos/helpers";
import { assertProviderAccountUsableBy } from "../_userProviderAccounts/defaults";
import { CHANGELOG_AUTOMATION_TITLE } from "../_changelog/entry";
import {
  automationCronspec,
  getSystemAutomation,
  resolveAutomationDoc,
} from "./systemAutomations";
import {
  USER_REPO_EVENTS,
  type AutomationTrigger,
  type RepoEventKind,
} from "../_automationEvents/labels";

const automationDoc = v.object({
  _id: v.id("automations"),
  _creationTime: v.number(),
  ...automationFields,
});

function visibleAutomation(
  automation: Doc<"automations"> | null,
): Doc<"automations"> | null {
  const visible = entityVisible(automation);
  return visible ? resolveAutomationDoc(visible) : null;
}

function assertTitleNotReserved(title: string): void {
  if (title.trim() === CHANGELOG_AUTOMATION_TITLE) {
    throw new Error("That automation title is reserved");
  }
}

export const list = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(automationDoc),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return [];
    }
    return await listAutomationsForRepo(ctx.db, args.repoId);
  },
});

export const get = authQuery({
  args: { id: v.id("automations") },
  returns: v.union(automationDoc, v.null()),
  handler: async (ctx, args) => {
    const automation = await ctx.db.get(args.id);
    if (!automation) return null;
    if (!(await hasRepoAccess(ctx.db, automation.repoId, ctx.userId))) {
      return null;
    }
    return visibleAutomation(automation);
  },
});

export const getByNumId = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    numId: v.number(),
  },
  returns: v.union(automationDoc, v.null()),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      return null;
    }
    const automation = await ctx.db
      .query("automations")
      .withIndex("by_repo_and_numId", (q) =>
        q.eq("repoId", args.repoId).eq("numId", args.numId),
      )
      .first();
    if (automation) return visibleAutomation(automation);

    const canonicalId = await resolveCanonicalRepoId(ctx.db, args.repoId);
    if (canonicalId === args.repoId) return null;
    const sharedAutomation = await ctx.db
      .query("automations")
      .withIndex("by_repo_and_numId", (q) =>
        q.eq("repoId", canonicalId).eq("numId", args.numId),
      )
      .first();
    if (!sharedAutomation || sharedAutomation.shared !== true) return null;
    return visibleAutomation(sharedAutomation);
  },
});

export const create = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    title: v.string(),
  },
  returns: v.id("automations"),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      throw new Error("Not authorized");
    }
    assertTitleNotReserved(args.title);
    const now = Date.now();
    const numId = await allocateNumId(ctx.db, args.repoId, "automations");
    return await ctx.db.insert("automations", {
      repoId: args.repoId,
      title: args.title,
      description: "",
      cronSchedule: "",
      enabled: false,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
      numId,
    });
  },
});

function sameEvents(
  a: ReadonlyArray<RepoEventKind>,
  b: ReadonlyArray<RepoEventKind>,
): boolean {
  return a.length === b.length && a.every((event) => b.includes(event));
}

function assertUserTrigger(trigger: AutomationTrigger): void {
  if (trigger.kind !== "event") return;
  if (trigger.events.length === 0) {
    throw new Error("Switch on at least one event");
  }
  if (!trigger.events.every((event) => USER_REPO_EVENTS.includes(event))) {
    throw new Error("That event is only for Eva's built-in automations");
  }
}

export const update = authMutation({
  args: {
    id: v.id("automations"),
    contextRepoId: v.optional(v.id("githubRepos")),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    cronSchedule: v.optional(v.string()),
    trigger: v.optional(automationTriggerValidator),
    model: v.optional(aiModelValidator),
    providerAccountId: v.optional(
      v.union(v.id("userProviderAccounts"), v.null()),
    ),
    reasoningLevel: v.optional(reasoningLevelValidator),
    thinkingEnabled: v.optional(v.boolean()),
    use1mContext: v.optional(v.boolean()),
    fastMode: v.optional(v.boolean()),
    enabled: v.optional(v.boolean()),
    readOnly: v.optional(v.boolean()),
    actionsEnabled: v.optional(v.boolean()),
    shared: v.optional(v.boolean()),
    sendEmail: v.optional(v.boolean()),
    autoStartTasks: v.optional(v.boolean()),
    autoMerge: v.optional(v.boolean()),
    emailAutoSend: v.optional(v.boolean()),
    makeVideo: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const automation = await getAutomationWithAccess(
      ctx.db,
      args.id,
      ctx.userId,
    );

    if (automation.systemKey !== undefined) {
      const editsDefinition =
        args.title !== undefined ||
        args.description !== undefined ||
        args.readOnly !== undefined ||
        args.actionsEnabled !== undefined ||
        args.shared !== undefined;
      if (editsDefinition) {
        throw new Error(
          "A system automation's title, prompt and mode are managed by eva",
        );
      }
      const catalogTrigger = getSystemAutomation(automation.systemKey)?.trigger;
      if (
        args.trigger !== undefined &&
        (catalogTrigger === undefined ||
          catalogTrigger.kind !== args.trigger.kind ||
          (catalogTrigger.kind === "event" &&
            args.trigger.kind === "event" &&
            !sameEvents(catalogTrigger.events, args.trigger.events)))
      ) {
        throw new Error("A system automation's trigger is managed by eva");
      }
    } else if (args.trigger !== undefined) {
      assertUserTrigger(args.trigger);
    }

    if (args.title !== undefined && args.title !== automation.title) {
      if (automation.title === CHANGELOG_AUTOMATION_TITLE) {
        throw new Error("What's New depends on this title, so it can't change");
      }
      assertTitleNotReserved(args.title);
    }

    const patch: Partial<Doc<"automations">> = { updatedAt: Date.now() };
    if (args.title !== undefined) patch.title = args.title;
    if (args.description !== undefined) patch.description = args.description;
    if (args.cronSchedule !== undefined) patch.cronSchedule = args.cronSchedule;
    if (args.trigger !== undefined) patch.trigger = args.trigger;
    if (args.model !== undefined) patch.model = args.model;
    if (args.reasoningLevel !== undefined)
      patch.reasoningLevel = args.reasoningLevel;
    if (args.thinkingEnabled !== undefined)
      patch.thinkingEnabled = args.thinkingEnabled;
    if (args.use1mContext !== undefined) patch.use1mContext = args.use1mContext;
    if (args.fastMode !== undefined) patch.fastMode = args.fastMode;
    if (args.providerAccountId !== undefined) {
      patch.providerAccountId = await assertProviderAccountUsableBy(
        ctx.db,
        args.providerAccountId,
        automation.createdBy,
      );
    }
    if (args.enabled !== undefined) patch.enabled = args.enabled;
    if (args.readOnly !== undefined) patch.readOnly = args.readOnly;
    if (args.actionsEnabled !== undefined)
      patch.actionsEnabled = args.actionsEnabled;
    if (args.sendEmail !== undefined) patch.sendEmail = args.sendEmail;
    if (args.autoStartTasks !== undefined) {
      patch.autoStartTasks = args.autoStartTasks;
    }
    if (args.autoMerge !== undefined) patch.autoMerge = args.autoMerge;
    if (args.emailAutoSend !== undefined)
      patch.emailAutoSend = args.emailAutoSend;
    if (args.makeVideo !== undefined) patch.makeVideo = args.makeVideo;

    if (args.shared !== undefined) {
      if (args.contextRepoId === undefined) {
        throw new Error("contextRepoId is required when updating shared");
      }
      if (!(await hasRepoAccess(ctx.db, args.contextRepoId, ctx.userId))) {
        throw new Error("Not authorized");
      }
      patch.shared = args.shared;
      patch.repoId = await resolveAutomationRepoId(
        ctx.db,
        args.contextRepoId,
        args.shared,
      );
    }

    const cronName = `automation-${String(args.id)}`;
    patch.cronJobId = await safeReplaceCron(ctx, {
      name: cronName,
      cronspec: automationCronspec({ ...automation, ...patch }),
      handler: internal.automations.triggerAutomation,
      args: { automationId: args.id },
    });

    await ctx.db.patch(args.id, patch);
    if ((automation.sendEmail || patch.sendEmail) &&
        (patch.repoId !== undefined || patch.title !== undefined || patch.sendEmail !== undefined)) {
      await invalidateInboxScope(ctx, automation.createdBy);
    }
    return null;
  },
});

export const remove = authMutation({
  args: { id: v.id("automations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const automation = await ctx.db.get(args.id);
    if (!automation) return null;
    if (!(await hasRepoAccess(ctx.db, automation.repoId, ctx.userId))) {
      throw new Error("Not authorized");
    }
    const cronName = `automation-${String(args.id)}`;
    await safeDeleteCron(ctx, cronName);

    await ctx.db.patch(args.id, {
      enabled: false,
      cronJobId: undefined,
      deletedAt: Date.now(),
      updatedAt: Date.now(),
    });
    if (automation.sendEmail) await invalidateInboxScope(ctx, automation.createdBy);
    return null;
  },
});
