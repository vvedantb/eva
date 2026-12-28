import { v } from "convex/values";
import { authQuery, authMutation, hasRepoAccess } from "./functions";
import { appTabFields } from "./validators";
import { literalUnion } from "./_validators/enums";
import { APP_TAB_ICON_NAMES } from "@eva/shared/appTabIcons";
import { RESERVED_APP_TAB_SLUGS, slugifyAppTabName } from "@eva/shared/appTabSlug";
import type { Doc, Id } from "./_generated/dataModel";
import { SMALL_SET_LIMIT } from "./_shared/readLimits";

const appTabIconValidator = literalUnion(APP_TAB_ICON_NAMES);

const appTabValidator = v.object({
  _id: v.id("appTabs"),
  _creationTime: v.number(),
  ...appTabFields,
});

/** Lists all custom tabs for an app (a repo row), enabled and disabled, ordered. */
export const list = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(appTabValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const tabs = await ctx.db
      .query("appTabs")
      .withIndex("by_repo", (q) => q.eq("repoId", args.repoId))
      .take(SMALL_SET_LIMIT);
    return tabs.sort((a, b) => a.order - b.order);
  },
});

function assertUniqueAppTabSlug(
  name: string,
  existing: ReadonlyArray<Doc<"appTabs">>,
  excludeId?: Id<"appTabs">,
): void {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");
  const slug = slugifyAppTabName(trimmed);
  if (!slug) {
    throw new Error("Name must contain letters or numbers");
  }
  if (RESERVED_APP_TAB_SLUGS.has(slug)) {
    throw new Error(`"${trimmed}" is reserved for a built-in tab`);
  }
  const conflict = existing.find(
    (tab) => tab._id !== excludeId && slugifyAppTabName(tab.name) === slug,
  );
  if (conflict) {
    throw new Error(`A tab named "${conflict.name}" already exists`);
  }
}

/** Creates a custom tab for an app, appended after the existing tabs. */
export const create = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    name: v.string(),
    icon: appTabIconValidator,
    port: v.number(),
    enabled: v.boolean(),
  },
  returns: v.id("appTabs"),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) {
      throw new Error("Not authorized");
    }
    const existing = await ctx.db
      .query("appTabs")
      .withIndex("by_repo", (q) => q.eq("repoId", args.repoId))
      .take(SMALL_SET_LIMIT);
    assertUniqueAppTabSlug(args.name, existing);
    const order =
      existing.reduce((max, tab) => Math.max(max, tab.order), -1) + 1;
    return await ctx.db.insert("appTabs", {
      repoId: args.repoId,
      name: args.name.trim(),
      icon: args.icon,
      port: args.port,
      enabled: args.enabled,
      order,
    });
  },
});

/** Changes only the fields it is given, so two edits of one tab cannot undo each other. */
export const update = authMutation({
  args: {
    id: v.id("appTabs"),
    name: v.optional(v.string()),
    icon: v.optional(appTabIconValidator),
    port: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tab = await ctx.db.get(args.id);
    if (!tab) throw new Error("Tab not found");
    if (!(await hasRepoAccess(ctx.db, tab.repoId, ctx.userId)))
      throw new Error("Not authorized");
    if (args.name !== undefined) {
      const existing = await ctx.db
        .query("appTabs")
        .withIndex("by_repo", (q) => q.eq("repoId", tab.repoId))
        .take(SMALL_SET_LIMIT);
      assertUniqueAppTabSlug(args.name, existing, args.id);
    }
    await ctx.db.patch(args.id, {
      ...(args.name !== undefined ? { name: args.name.trim() } : {}),
      ...(args.icon !== undefined ? { icon: args.icon } : {}),
      ...(args.port !== undefined ? { port: args.port } : {}),
    });
    return null;
  },
});

export const toggleEnabled = authMutation({
  args: { id: v.id("appTabs"), enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tab = await ctx.db.get(args.id);
    if (!tab) throw new Error("Tab not found");
    if (!(await hasRepoAccess(ctx.db, tab.repoId, ctx.userId)))
      throw new Error("Not authorized");
    await ctx.db.patch(args.id, { enabled: args.enabled });
    return null;
  },
});

export const remove = authMutation({
  args: { id: v.id("appTabs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tab = await ctx.db.get(args.id);
    if (!tab) throw new Error("Tab not found");
    if (!(await hasRepoAccess(ctx.db, tab.repoId, ctx.userId)))
      throw new Error("Not authorized");
    await ctx.db.delete(args.id);
    return null;
  },
});
