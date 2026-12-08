import { createFileRoute } from "@tanstack/react-router";
import { prefetchAllAppsQuickTasks } from "@/lib/convexPrefetch";
import { QuickTasksAllClient } from "./quick-tasks/QuickTasksAllClient";

export const Route = createFileRoute("/_global/quick-tasks")({
  staticData: { title: "Quick Tasks" },
  loader: ({ location }) => {
    void prefetchAllAppsQuickTasks(location.searchStr).catch(() => undefined);
  },
  component: QuickTasksAllClient,
});
