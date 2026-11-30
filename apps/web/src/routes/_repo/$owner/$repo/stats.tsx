import { createFileRoute } from "@tanstack/react-router";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";

export const Route = createFileRoute("/_repo/$owner/$repo/stats")({
  component: RepoStatsRedirect,
});

function RepoStatsRedirect() {
  return <RedirectToCrossAppPage path="/stats" />;
}
