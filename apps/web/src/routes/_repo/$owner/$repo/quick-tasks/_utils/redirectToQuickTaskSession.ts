import { api } from "@eva/backend";
import { parseEvaTaskLink } from "@eva/shared";
import { quickTaskLinkHref } from "@eva/shared/quickTaskSessionPage";
import { redirect, type ParsedLocation } from "@tanstack/react-router";
import { queryBeforeDraw } from "@/lib/convexPrefetch";
import { repoHref, toInternalRepoHref } from "@/lib/utils/repoUrl";
import { readQuickTaskView } from "./quickTaskViewStorage";
import { sessionPageArgs } from "./useQuickTaskSessionHref";
import { quickTaskSandboxTab } from "./useQuickTaskRouteState";

/**
 * Sends an old `/quick-tasks/<numId>` link to its session's page before the
 * Quick Tasks page draws (`quickTaskLinkHref`). It runs in the Quick Tasks
 * route's loader, which is the route that draws, with one read
 * (`queryBeforeDraw`: over HTTP with Clerk's token on a cold link, as Convex
 * signs in only after the first draw). The page's own
 * `useQuickTaskSessionHref` reads the same args. A failed read lets the page
 * load the normal way; any other address returns at once.
 */
export async function redirectToQuickTaskSession(
  params: { owner: string; repo: string },
  location: ParsedLocation,
  getConvexToken: () => Promise<string | null>,
): Promise<void> {
  const link = parseEvaTaskLink(location.pathname, window.location.origin);
  if (link === null) return;
  const args = sessionPageArgs(params, link.numId);
  const page = await queryBeforeDraw(
    api.agentTasks.sessionPageByNumId,
    args,
    getConvexToken,
  ).catch(() => null);
  const href = quickTaskLinkHref(
    repoHref(args.owner, args.name, args.appName),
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
