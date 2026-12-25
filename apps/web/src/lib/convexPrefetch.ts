import { api } from "@eva/backend";
import type { FunctionArgs, FunctionReference } from "convex/server";
import { convex } from "@/lib/convex";
import { decodeRepoParam } from "@/lib/utils/repoUrl";
import { resolveAppFilter } from "@eva/shared/appFilter";
import { initialAppFilterValue } from "@/lib/hooks/useAppFilter";
import { QUICK_TASK_LIST_DEFAULTS } from "@eva/shared";
import { quickTaskFirstQueries } from "@eva/shared/quickTaskColumns";
import { clearLastResults } from "@eva/shared/pagedColumns";

const PREFETCH_HOLD_MS = 30_000;

let convexAuthenticated = false;

export function setConvexAuthenticated(value: boolean) {
  convexAuthenticated = value;
  if (!value) clearLastResults();
}

export function prewarm<Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query>,
) {
  if (!convexAuthenticated) return;
  convex.prewarmQuery({ query, args, extendSubscriptionFor: PREFETCH_HOLD_MS });
}

export async function prefetchRepo(params: { owner: string; repo: string }) {
  if (!convexAuthenticated) return null;
  const { name, appName } = decodeRepoParam(params.repo);
  return convex.query(api.githubRepos.getByOwnerAndName, {
    owner: params.owner,
    name,
    appName,
  });
}

async function prefetchApps(searchStr: string) {
  if (!convexAuthenticated) return null;
  const repos = await convex.query(api.githubRepos.list, {});
  return resolveAppFilter(repos, initialAppFilterValue(searchStr)).apps ?? null;
}

export async function prefetchAllAppsProjects(searchStr: string) {
  const apps = await prefetchApps(searchStr);
  if (apps === null) return;
  prewarm(api.users.listAll, {});
  for (const app of apps) {
    prewarm(api.projects.list, { repoId: app._id });
    prewarm(api.projects.listStatusesForRepo, { repoId: app._id });
  }
}

export async function prefetchBoard(searchStr: string) {
  const apps = await prefetchApps(searchStr);
  if (apps === null) return;
  prewarm(api.users.listAll, {});
  prewarm(api.auth.me, {});
  for (const app of apps) {
    const byRepo = { repoId: app._id };
    prewarm(api.sessions.listDrafts, byRepo);
    prewarm(api.projects.list, byRepo);
    prewarm(api.projects.listStatusesForRepo, byRepo);
    prewarm(api.drafts.listMarks, byRepo);
  }
  const params = [...new URLSearchParams(searchStr).keys()];
  if (params.some((key) => key !== "app")) return;
  const repoIds = apps.map((app) => app._id);
  for (const { page, count } of quickTaskFirstQueries(repoIds, QUICK_TASK_LIST_DEFAULTS)) {
    prewarm(api.sessions.listBoardPage, page);
    prewarm(api.sessions.countBoard, count);
  }
}
