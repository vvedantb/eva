import { Navigate, useLocation } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

/**
 * Legacy per-app address (`/owner/repo/stats`) → its cross-app page with that
 * app picked (`/stats?app=<id>`). Other query params (`?range=7d`) carry over;
 * `search` sets or replaces some.
 */
export function RedirectToCrossAppPage({ path, search = {} }: {
  path: "/stats" | "/stats/usage" | "/stats/runs" | "/today" | "/board";
  search?: Record<string, string>;
}) {
  const { repo } = useRepo();
  const { searchStr } = useLocation();
  const params = new URLSearchParams(searchStr);
  params.set("app", repo._id);
  for (const [key, value] of Object.entries(search)) params.set(key, value);
  return <Navigate {...hrefToNavigateOptions(`${path}?${params}`)} replace />;
}
