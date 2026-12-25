import { v } from "convex/values";
import { query } from "./_generated/server";

/**
 * Public and unauthenticated: the apps ask this to learn whether a quiet
 * connection still answers. `at` only makes each ask a new query, so that the
 * client sends it rather than answer it from its cache.
 */
export const ping = query({
  args: { at: v.number() },
  returns: v.null(),
  handler: async () => null,
});
