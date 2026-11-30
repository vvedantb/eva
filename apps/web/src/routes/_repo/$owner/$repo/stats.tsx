import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

export const Route = createFileRoute("/_repo/$owner/$repo/stats")({
  component: RepoStatsRedirect,
});

function RepoStatsRedirect() {
  const { repo } = useRepo();
  return <Navigate {...hrefToNavigateOptions(`/stats?app=${repo._id}`)} replace />;
}
