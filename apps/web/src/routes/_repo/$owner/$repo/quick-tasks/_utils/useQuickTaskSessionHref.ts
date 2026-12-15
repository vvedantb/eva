import { api } from "@eva/backend";
import { quickTaskLinkHref } from "@eva/shared/quickTaskSessionPage";
import { useParams } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useRepo } from "@/lib/contexts/RepoContext";
import { decodeRepoParam, toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { TaskRouteSandboxTab } from "@/lib/search-params";

/** `agentTasks.sessionPageByNumId` args from the route's repo params. */
function sessionPageArgs(
  params: { owner: string; repo: string },
  numId: number,
) {
  const { name, appName } = decodeRepoParam(params.repo);
  return { owner: params.owner, name, appName, numId };
}

/**
 * Where the open `/quick-tasks/<numId>` address goes instead
 * (`quickTaskLinkHref`): undefined while it loads, null when the page stays.
 * It also follows later changes, such as a draft that starts its session.
 */
export function useQuickTaskSessionHref(
  numId: number | null,
  options: {
    sandboxTab: TaskRouteSandboxTab | undefined;
    sessionRecordsOnly: boolean;
  },
): string | null | undefined {
  const { basePath } = useRepo();
  const params = useParams({ from: "/_repo/$owner/$repo" });
  const page = useQuery(
    api.agentTasks.sessionPageByNumId,
    numId === null ? "skip" : sessionPageArgs(params, numId),
  );
  if (numId === null) return null;
  if (page === undefined) return undefined;
  const href = quickTaskLinkHref(basePath, page, options);
  return href === null ? null : toInternalRepoHref(href);
}
