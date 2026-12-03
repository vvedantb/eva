import { createFileRoute } from "@tanstack/react-router";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";

export const Route = createFileRoute("/_repo/$owner/$repo/today")({
  component: RepoTodayRedirect,
});

function RepoTodayRedirect() {
  return <RedirectToCrossAppPage path="/today" />;
}
