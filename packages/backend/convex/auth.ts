import { invalidateInboxScope } from "./_inboxScope";
import { internal } from "./_generated/api";
import { mutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import {
  themeValidator,
  roleUserValidator,
  customThemeValidator,
  userFields,
  experimentalFlagKeyValidator,
  resolvedExperimentalFlagsValidator,
  isShortcutId,
  shortcutOverridesValidator,
} from "./validators";
import { authQuery, authMutation } from "./functions";
import { getCurrentUserId, userAuth } from "./_auth/currentUser";
import { resolveExperimentalFlags } from "./_auth/experimentalFlags";
import type { ExperimentalFlagKey } from "./_auth/experimentalFlags";
import type { Doc } from "./_generated/dataModel";
import { resolveNotificationPrefs } from "@eva/shared/notificationRouting";
import { simpleViewFlagsPatch } from "@eva/shared/simpleView";

/** Returns the Clerk ID for a given user, or null if the user doesn't exist. */
export const getUserClerkId = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    return user?.clerkId ?? null;
  },
});

export const getUserByClerkId = internalQuery({
  args: { clerkId: v.string() },
  returns: v.union(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      ...userFields,
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    return userAuth.getUserByClerkId(ctx, args.clerkId);
  },
});

export const getUserIdFromIdentity = internalQuery({
  args: {},
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx) => {
    return await getCurrentUserId(ctx);
  },
});

export const me = authQuery({
  args: {},
  returns: v.id("users"),
  handler: async (ctx) => {
    return ctx.userId;
  },
});

type ProfileField = "email" | "firstName" | "lastName" | "fullName";
const PROFILE_FIELDS: ReadonlyArray<ProfileField> = [
  "email",
  "firstName",
  "lastName",
  "fullName",
];

/**
 * Resolves the current Clerk identity to a user record, creating one only as a
 * last resort. Lookup order: Clerk ID, then verified email (rebinding that
 * record's Clerk ID), then insert.
 */
export const ensureUserExists = mutation({
  args: {},
  returns: v.object({
    userId: v.id("users"),
    wasCreated: v.boolean(),
  }),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const clerkUserId = identity.subject;
    const email = identity.email || "";

    if (!clerkUserId) {
      throw new Error("Clerk user ID is required");
    }

    const profile: Partial<Pick<Doc<"users">, ProfileField>> = {
      ...(email ? { email } : {}),
      ...(typeof identity.firstName === "string"
        ? { firstName: identity.firstName }
        : {}),
      ...(typeof identity.lastName === "string"
        ? { lastName: identity.lastName }
        : {}),
      ...(typeof identity.name === "string" ? { fullName: identity.name } : {}),
    };

    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkUserId))
      .first();

    if (existingUser) {
      const needsUpdate = PROFILE_FIELDS.some(
        (field) =>
          profile[field] !== undefined &&
          profile[field] !== existingUser[field],
      );
      if (needsUpdate) {
        await ctx.db.patch(existingUser._id, profile);
      }

      return {
        userId: existingUser._id,
        wasCreated: false,
      };
    }

    if (email && identity.emailVerified === true) {
      const userWithSameEmail = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();

      if (userWithSameEmail) {
        console.warn(
          `Rebinding user ${userWithSameEmail._id} from Clerk ID ${userWithSameEmail.clerkId ?? "(none)"} to ${clerkUserId} via email match`,
        );

        await invalidateInboxScope(ctx, userWithSameEmail._id);
        await ctx.db.patch(userWithSameEmail._id, {
          ...profile,
          clerkId: clerkUserId,
        });

        return {
          userId: userWithSameEmail._id,
          wasCreated: false,
        };
      }
    }

    const userId = await ctx.db.insert("users", {
      ...profile,
      clerkId: clerkUserId,
    });

    await ctx.scheduler.runAfter(0, internal.migrations.refreshInboxScope, { userId });
    return {
      userId,
      wasCreated: true,
    };
  },
});

export const getTheme = authQuery({
  args: {},
  returns: v.union(themeValidator, v.null()),
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    return user?.theme ?? null;
  },
});

export const setTheme = authMutation({
  args: { theme: themeValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(ctx.userId, { theme: args.theme });
    return null;
  },
});

/** The current user's email and push choices, defaults filled in. */
export const getNotificationPrefs = authQuery({
  args: {},
  returns: v.object({
    email: v.boolean(),
    push: v.boolean(),
    productUpdates: v.boolean(),
  }),
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    return resolveNotificationPrefs(user?.notificationPrefs);
  },
});

/** Sets the given notification choices; a missing key keeps its value. */
export const setNotificationPrefs = authMutation({
  args: {
    email: v.optional(v.boolean()),
    push: v.optional(v.boolean()),
    productUpdates: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(ctx.userId);
    await ctx.db.patch(ctx.userId, {
      notificationPrefs: { ...user?.notificationPrefs, ...args },
    });
    return null;
  },
});

/**
 * All experimental opt-in flags for the current user. Missing / unset keys are
 * false.
 */
export const getExperimentalFlags = authQuery({
  args: {},
  returns: resolvedExperimentalFlagsValidator,
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    return resolveExperimentalFlags(user);
  },
});

export const getExperimentalFlagsInternal = internalQuery({
  args: { userId: v.id("users") },
  returns: resolvedExperimentalFlagsValidator,
  handler: async (ctx, args) => {
    return resolveExperimentalFlags(await ctx.db.get(args.userId));
  },
});

export const setExperimentalFlag = authMutation({
  args: {
    key: experimentalFlagKeyValidator,
    enabled: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(ctx.userId);
    if (!user) {
      throw new Error("User not found");
    }
    const key: ExperimentalFlagKey = args.key;
    await ctx.db.patch(ctx.userId, {
      experimentalFlags: {
        ...user.experimentalFlags,
        [key]: args.enabled,
      },
    });
    return null;
  },
});

/** The Simple view master toggle: sets every Simple view part at once. */
export const setSimpleView = authMutation({
  args: { enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(ctx.userId);
    if (!user) {
      throw new Error("User not found");
    }
    await ctx.db.patch(ctx.userId, {
      experimentalFlags: {
        ...user.experimentalFlags,
        ...simpleViewFlagsPatch(args.enabled),
      },
    });
    return null;
  },
});

/**
 * The current user's rebound keyboard shortcuts (settings → Shortcuts). Sparse:
 * an absent id means the client default is in force.
 */
export const getShortcutOverrides = authQuery({
  args: {},
  returns: shortcutOverridesValidator,
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    return user?.shortcutOverrides ?? {};
  },
});

/**
 * Rebinds one shortcut for the current user. Passing `null` drops the override
 * so the shortcut falls back to its default combo.
 */
export const setShortcutOverride = authMutation({
  args: {
    id: v.string(),
    hotkey: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!isShortcutId(args.id)) {
      throw new Error(`Unknown shortcut id: ${args.id}`);
    }
    const user = await ctx.db.get(ctx.userId);
    if (!user) {
      throw new Error("User not found");
    }
    const next = { ...user.shortcutOverrides };
    if (args.hotkey === null) {
      delete next[args.id];
    } else {
      next[args.id] = args.hotkey;
    }
    await ctx.db.patch(ctx.userId, { shortcutOverrides: next });
    return null;
  },
});

export const resetShortcutOverrides = authMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.db.patch(ctx.userId, { shortcutOverrides: {} });
    return null;
  },
});

export const getCustomTheme = authQuery({
  args: {},
  returns: v.union(customThemeValidator, v.null()),
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    return user?.customTheme ?? null;
  },
});

export const setCustomTheme = authMutation({
  args: { customTheme: customThemeValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(ctx.userId, { customTheme: args.customTheme });
    return null;
  },
});

export const getPersonalisation = authQuery({
  args: {},
  returns: v.object({
    role: v.union(roleUserValidator, v.null()),
    customInstructions: v.union(v.string(), v.null()),
  }),
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    return {
      role: user?.role ?? null,
      customInstructions: user?.customInstructions ?? null,
    };
  },
});

export const setCustomInstructions = authMutation({
  args: { customInstructions: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(ctx.userId, {
      customInstructions: args.customInstructions || undefined,
    });
    return null;
  },
});

export const setRole = authMutation({
  args: { role: v.union(roleUserValidator, v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(ctx.userId, {
      role: args.role ?? undefined,
    });
    return null;
  },
});

export const getOnboardingStatus = authQuery({
  args: {},
  returns: v.object({ show: v.boolean() }),
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    if (!user) return { show: false };
    if (user.onboardingCompletedAt) return { show: false };

    return { show: true };
  },
});

/** Marks the welcome setup flow as completed (continue or skip). */
export const completeOnboarding = authMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await ctx.db.patch(ctx.userId, { onboardingCompletedAt: Date.now() });
    return null;
  },
});

export const getToolbarVisible = authQuery({
  args: {},
  returns: v.union(v.boolean(), v.null()),
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    return user?.toolbarVisible ?? null;
  },
});

export const setToolbarVisible = authMutation({
  args: { visible: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(ctx.userId, { toolbarVisible: args.visible });
    return null;
  },
});
