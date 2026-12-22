import { createFileRoute } from "@tanstack/react-router";
import { prefetchSessionsBoard } from "@/lib/convexPrefetch";
import { SessionsBoardClient } from "./sessions-board/SessionsBoardClient";

export const Route = createFileRoute("/_global/sessions_/board")({
  staticData: { title: "Board" },
  loader: ({ location }) => {
    void prefetchSessionsBoard(location.searchStr).catch(() => undefined);
  },
  component: SessionsBoardClient,
});
