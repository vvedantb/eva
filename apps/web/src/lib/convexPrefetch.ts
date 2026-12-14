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
let authWaiters: Array<() => void> = [];

/** Tracks the Convex session; its end drops the last query results, as they belong to the signed-out user. */
export function setConvexAuthenticated(value: boolean) {
  convexAuthenticated = value;
  if (!value) {
    clearLastResults();
    return;
  }
  const waiters = authWaiters;
  authWaiters = [];
  for (const resolve of waiters) resolve();
}

/**
 * Resolves once sign-in has reached Convex. A loader that must read before
 * its page draws awaits it: a cold link runs before the Convex session starts.
 * A sign-in that never reaches Convex leaves it pending; `AuthGate` then
 * leaves the page.
 */
export function whenConvexAuthenticated(): Promise<void> {
  if (convexAuthenticated) return Promise.resolve();
  return new Promise((resolve) => {
    authWaiters.push(resolve);
  });
}

/**
 * Warms one query in the Convex client cache for a route about to open.
 * Args must match the page's own subscription exactly, or the warm result
 * sits under a different key. Skipped until Convex is authenticated.
 */
export function prewarm<Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query>,
) {
  if (!convexAuthenticated) return;
  convex.prewarmQuery({ query, args, extendSubscriptionFor: PREFETCH_HOLD_MS });
}

/**
 * The repo a `/$owner/$repo/…` route param pair names, or null — also null
 * before Convex is authenticated, so the page loads the normal way.
 */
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

/** Warms the Projects page: the people list and each app's projects and their statuses. */
export async function prefetchAllAppsProjects(searchStr: string) {
  const apps = await prefetchApps(searchStr);
  if (apps === null) return;
  prewarm(api.users.listAll, {});
  for (const app of apps) {
    prewarm(api.projects.list, { repoId: app._id });
    prewarm(api.projects.listStatusesForRepo, { repoId: app._id });
  }
}

/**
 * Warms the Quick Tasks page: each app's drafts, projects and draft marks,
 * and, when the link carries no filters, each column's first page and count
 * (`quickTaskFirstQueries`) under the default filters.
 */
export async function prefetchAllAppsQuickTasks(searchStr: string) {
  const apps = await prefetchApps(searchStr);
  if (apps === null) return;
  prewarm(api.users.listAll, {});
  prewarm(api.auth.me, {});
  for (const app of apps) {
    const byRepo = { repoId: app._id };
    prewarm(api.agentTasks.listDrafts, byRepo);
    prewarm(api.projects.list, byRepo);
    prewarm(api.drafts.listMarks, byRepo);
  }
  const params = [...new URLSearchParams(searchStr).keys()];
  if (params.some((key) => key !== "app")) return;
  const repoIds = apps.map((app) => app._id);
  for (const { page, count } of quickTaskFirstQueries(repoIds, QUICK_TASK_LIST_DEFAULTS)) {
    prewarm(api.agentTasks.listQuickTaskPage, page);
    prewarm(api.agentTasks.countQuickTasks, count);
  }
}
