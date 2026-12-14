import { api } from "@eva/backend";
import { quickTaskLinkHref } from "@eva/shared/quickTaskSessionPage";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { TaskRouteSandboxTab } from "@/lib/search-params";

/**
 * Where the open `/quick-tasks/<numId>` address goes instead
 * (`quickTaskLinkHref`): undefined while it loads, null when the page stays.
 * The route loader (`redirectToQuickTaskSession`) already redirects a link
 * before the page draws and keeps this read warm; the hook follows changes
 * after that, such as a draft that starts its session.
 */
export function useQuickTaskSessionHref(
  numId: number | null,
  options: {
    sandboxTab: TaskRouteSandboxTab | undefined;
    sessionRecordsOnly: boolean;
  },
): string | null | undefined {
  const { basePath, repoId } = useRepo();
  const page = useQuery(
    api.agentTasks.sessionPageByNumId,
    numId === null ? "skip" : { repoId, numId },
  );
  if (numId === null) return null;
  if (page === undefined) return undefined;
  const href = quickTaskLinkHref(basePath, page, options);
  return href === null ? null : toInternalRepoHref(href);
}
