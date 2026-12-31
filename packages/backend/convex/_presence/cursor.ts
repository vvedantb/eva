import { v, type ObjectType } from "convex/values";
import { ACCENT_COLORS, lookupAccent } from "@eva/shared/themeTokens";
import type { Doc } from "../_generated/dataModel";

/**
 * One user's pointer on a page. `x`/`y` are viewport percent (fallback);
 * `anchor` is the DOM path under the cursor with `ax`/`ay` inside it, `hover`
 * the interactive element under it, `scrollPath`/`scrollRatio` the last
 * scrolled container, and `click` marks a click for the ripple.
 */
export const cursorFields = {
  x: v.number(),
  y: v.number(),
  anchor: v.optional(v.string()),
  ax: v.optional(v.number()),
  ay: v.optional(v.number()),
  hover: v.optional(v.string()),
  scrollPath: v.optional(v.string()),
  scrollRatio: v.optional(v.number()),
  click: v.optional(v.boolean()),
};

/** The user's accent as a hex colour, so clients need no colour table. */
export function cursorColor(user: Doc<"users">): string {
  const accent = user.customTheme?.accentColor;
  return ((accent && lookupAccent(accent)) ?? ACCENT_COLORS.zinc).preview;
}

/** What a cursor room stores for one user: the pointer, and how to draw it. */
export function cursorData(
  user: Doc<"users">,
  cursor: ObjectType<typeof cursorFields>,
) {
  return {
    ...cursor,
    firstName: user.firstName ?? user.fullName ?? "User",
    color: cursorColor(user),
    updatedAt: Date.now(),
  };
}
