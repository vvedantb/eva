import { createFileRoute } from "@tanstack/react-router";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";

export const Route = createFileRoute("/_repo/$owner/$repo/quick-tasks/")({
  component: QuickTasksRedirect,
});

function QuickTasksRedirect() {
  return <RedirectToCrossAppPage path="/board" search={{ show: "sessions" }} />;
}
