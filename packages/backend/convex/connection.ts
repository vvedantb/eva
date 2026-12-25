import { v } from "convex/values";
import { query } from "./_generated/server";

/**
 * Public and unauthenticated: the apps ask this to learn whether a quiet
 * connection still answers. Nothing may subscribe to it, as a client answers
 * a second ask from its cache.
 */
export const ping = query({
  args: {},
  returns: v.null(),
  handler: async () => null,
});
