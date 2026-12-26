import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";

/** An app's Hub address: the Hub filtered to that app. */
export const Route = createFileRoute("/_repo/$owner/$repo/automations/")({
  component: AppHubRedirect,
});

function AppHubRedirect() {
  const { repoId } = useRepo();
  return <Navigate to="/automations" search={{ app: repoId }} replace />;
}
