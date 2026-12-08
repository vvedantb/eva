/**
 * Keeps query subscriptions alive for a while after the last screen using
 * them unmounts, so going back to a page shows its data at once. Shared
 * hooks (`usePagedColumns`, `useQuickTaskColumns`) read through it, so both
 * apps mount it at the root.
 */
export { ConvexQueryCacheProvider as QueryCacheProvider } from "convex-helpers/react/cache/provider";
