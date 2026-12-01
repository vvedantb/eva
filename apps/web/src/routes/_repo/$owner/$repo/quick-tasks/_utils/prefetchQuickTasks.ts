import { api } from "@eva/backend";
import { prefetchRepo, prewarm } from "@/lib/convexPrefetch";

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
 * Warms the full task list an open task reads (prev/next, tags). Only on the
 * task route, which hover preloads, so the board never waits on it.
 */
export async function prefetchQuickTask(params: RepoParams) {
  const repo = await prefetchRepo(params);
  if (!repo) return;
  prewarm(api.agentTasks.getAllTasks, { repoId: repo._id });
}
