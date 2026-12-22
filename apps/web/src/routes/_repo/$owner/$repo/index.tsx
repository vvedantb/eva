import { createFileRoute } from "@tanstack/react-router";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";

export const Route = createFileRoute("/_repo/$owner/$repo/")({
  component: RepoHomeRedirect,
});

function RepoHomeRedirect() {
  return <RedirectToCrossAppPage path="/projects/board" />;
}
