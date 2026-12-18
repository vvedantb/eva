import { createFileRoute, useLocation } from "@tanstack/react-router";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";

export const Route = createFileRoute("/_repo/$owner/$repo/settings/logs")({
  component: UsageRedirect,
});

/** Settings → Usage moved to Stats: Overview is now Usage, Type and Project are now Runs. */
function UsageRedirect() {
  const { searchStr } = useLocation();
  const view = new URLSearchParams(searchStr).get("view");
  return (
    <RedirectToCrossAppPage
      path="/stats"
      search={{ view: view === "type" || view === "project" ? "runs" : "usage" }}
    />
  );
}
