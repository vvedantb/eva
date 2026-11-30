import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

export const Route = createFileRoute("/_repo/$owner/$repo/today")({
  component: RepoTodayRedirect,
});

function RepoTodayRedirect() {
  const { repo } = useRepo();
  return <Navigate {...hrefToNavigateOptions(`/today?app=${repo._id}`)} replace />;
}
