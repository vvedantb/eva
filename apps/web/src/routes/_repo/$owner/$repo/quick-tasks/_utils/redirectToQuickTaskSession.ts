import { api } from "@eva/backend";
import { parseEvaTaskLink } from "@eva/shared";
import { quickTaskLinkHref } from "@eva/shared/quickTaskSessionPage";
import { redirect, type ParsedLocation } from "@tanstack/react-router";
import { convex } from "@/lib/convex";
import {
  prefetchRepo,
  prewarm,
  whenConvexAuthenticated,
} from "@/lib/convexPrefetch";
import { repoHref, toInternalRepoHref } from "@/lib/utils/repoUrl";
import { readQuickTaskView } from "../_utils";
import { quickTaskSandboxTab } from "./useQuickTaskRouteState";

/**
 * Sends an old `/quick-tasks/<numId>` link to its session's page before the
 * Quick Tasks page draws (`quickTaskLinkHref`). It runs in the Quick Tasks
 * route's loader, which is the route that draws, and waits for sign-in to
 * reach Convex, as a cold link runs before that. The read stays warm, so the
 * page's own `useQuickTaskSessionHref` answers at once when there is no
 * redirect. A failed read lets the page load the normal way; any other
 * address returns at once.
 */
export async function redirectToQuickTaskSession(
  params: { owner: string; repo: string },
  location: ParsedLocation,
): Promise<void> {
  const link = parseEvaTaskLink(location.pathname, window.location.origin);
  if (link === null) return;
  console.log("[qt-debug] wait auth");
  await whenConvexAuthenticated();
  console.log("[qt-debug] auth ok");
  const repo = await prefetchRepo(params);
  if (!repo) return;
  const args = { repoId: repo._id, numId: link.numId };
  prewarm(api.agentTasks.sessionPageByNumId, args);
  const page = await convex
    .query(api.agentTasks.sessionPageByNumId, args)
    .catch(() => null);
  const href = quickTaskLinkHref(
    repoHref(repo.owner, repo.name, repo.rootDirectory),
    page,
    {
      sandboxTab: quickTaskSandboxTab(location.pathname),
      sessionRecordsOnly: readQuickTaskView() === "list",
    },
  );
  if (href === null) return;
  throw redirect({
    href: `${toInternalRepoHref(href)}${location.searchStr}`,
    replace: true,
  });
}
