import { createFileRoute } from "@tanstack/react-router";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";

export const Route = createFileRoute("/_repo/$owner/$repo/projects/")({
  component: RepoProjectsRedirect,
});

function RepoProjectsRedirect() {
  return <RedirectToCrossAppPage path="/board" search={{ show: "projects" }} />;
}
