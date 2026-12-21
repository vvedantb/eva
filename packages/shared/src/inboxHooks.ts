import { api, type Id } from "@eva/backend";
import type { useQuery as convexUseQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { mergeInboxRows, needsYouInboxRow } from "./inbox";

type InboxRow = FunctionReturnType<typeof api.inbox.list>[number];

export function inboxHooks(useQuery: typeof convexUseQuery) {
  return function useInboxRows(args: { repoId?: Id<"githubRepos"> } | "skip") {
    const needs = useQuery(api.needsYou.list, args);
    const chats = useQuery(api.inbox.list, args === "skip" ? "skip" : { ...args, section: "chats" });
    const alerts = useQuery(api.inbox.list, args === "skip" ? "skip" : { ...args, section: "alerts" });
    if (!needs || !chats || !alerts) return undefined;
    return mergeInboxRows<InboxRow>([...needs.map(needsYouInboxRow), ...chats, ...alerts]);
  };
}
