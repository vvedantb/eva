import { api, type Doc, type Id } from "@eva/backend";
import { usePaginatedQuery, useQuery } from "convex/react";
import { canRunByHand } from "./automations";

const PAGE_SIZE = 5;
const HISTORY_LIMIT = 50;

export function useHasActiveRun(automation: Pick<Doc<"automations">, "_id" | "trigger"> | undefined) {
  return useQuery(api.automations.hasActiveRun, automation && canRunByHand(automation.trigger)
    ? { automationId: automation._id }
    : "skip");
}

export function useAutomationHistory(automationId: Id<"automations"> | undefined) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.automations.listRuns,
    automationId ? { automationId } : "skip",
    { initialNumItems: PAGE_SIZE },
  );
  const remaining = HISTORY_LIMIT - results.length;
  return {
    runs: status === "LoadingFirstPage" ? undefined : results.slice(0, HISTORY_LIMIT),
    loadingMore: status === "LoadingMore",
    showOlder: remaining > 0 && (status === "CanLoadMore" || status === "LoadingMore")
      ? () => loadMore(Math.min(PAGE_SIZE, remaining))
      : undefined,
  };
}
