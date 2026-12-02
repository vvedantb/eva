import { api } from "@eva/backend";
import { prefetchRepo, prewarm } from "@/lib/convexPrefetch";
import { parseRouteNumId } from "@/lib/numId";

type RepoParams = { owner: string; repo: string };

/** Warms what the paged board reads besides its own pages. */
export async function prefetchQuickTasks(params: RepoParams) {
  const repo = await prefetchRepo(params);
  if (!repo) return;
  const byRepo = { repoId: repo._id };
  prewarm(api.agentTasks.listDrafts, byRepo);
  prewarm(api.projects.list, byRepo);
  prewarm(api.users.listAll, {});
}

/**
 * Warms what an open task reads first: the task itself
 * (`agentTasks.getByNumId`) and the lean list for prev/next and tags
 * (`agentTasks.listQuickTaskNav`, with no search and no last-run sort). Only
 * on the task route, which hover preloads, so the board never waits on it.
 */
export async function prefetchQuickTask(params: RepoParams & { numId: string }) {
  const repo = await prefetchRepo(params);
  if (!repo) return;
  prewarm(api.agentTasks.listQuickTaskNav, {
    repoId: repo._id,
    q: "",
    withLastRun: false,
  });
  const numId = parseRouteNumId(params.numId);
  if (numId !== null) {
    prewarm(api.agentTasks.getByNumId, { repoId: repo._id, numId });
  }
}
