import { createFileRoute } from "@tanstack/react-router";
import { prefetchQuickTasks } from "@/lib/convexPrefetch";
import { QuickTasksAllClient } from "./quick-tasks/QuickTasksAllClient";

export const Route = createFileRoute("/_global/quick-tasks")({
  staticData: { title: "Quick Tasks" },
  loader: ({ location }) => {
    void prefetchQuickTasks(location.searchStr).catch(() => undefined);
  },
  component: QuickTasksAllClient,
});
