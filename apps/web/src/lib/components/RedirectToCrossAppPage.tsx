import { Navigate, useLocation } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

/**
 * Legacy per-app address (`/owner/repo/stats`) → its cross-app page with that
 * app picked (`/stats?app=<id>`). Other query params (`?range=7d`) carry over.
 */
export function RedirectToCrossAppPage({ path }: {
  path: "/stats" | "/today" | "/projects/board" | "/sessions/board";
}) {
  const { repo } = useRepo();
  const { searchStr } = useLocation();
  const params = new URLSearchParams(searchStr);
  params.set("app", repo._id);
  return <Navigate {...hrefToNavigateOptions(`${path}?${params}`)} replace />;
}
