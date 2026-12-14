import { createFileRoute } from "@tanstack/react-router";
import { prefetchAllAppsQuickTasks } from "@/lib/convexPrefetch";
import { SessionsBoardClient } from "./sessions-board/SessionsBoardClient";

export const Route = createFileRoute("/_global/sessions_/board")({
  staticData: { title: "Board" },
  loader: ({ location }) => {
    void prefetchAllAppsQuickTasks(location.searchStr).catch(() => undefined);
  },
  component: SessionsBoardClient,
});
