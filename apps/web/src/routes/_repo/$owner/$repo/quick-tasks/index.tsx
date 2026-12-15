import { createFileRoute } from "@tanstack/react-router";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";
import { SESSIONS_BOARD_PATH } from "@/lib/components/sidebar/railViewPaths";

export const Route = createFileRoute("/_repo/$owner/$repo/quick-tasks/")({
  component: QuickTasksRedirect,
});

function QuickTasksRedirect() {
  return <RedirectToCrossAppPage path={SESSIONS_BOARD_PATH} />;
}
