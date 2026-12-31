import { createFileRoute } from "@tanstack/react-router";
import { prefetchBoard } from "@/lib/convexPrefetch";
import { BoardClient } from "./board/BoardClient";

export const Route = createFileRoute("/_global/board")({
  staticData: { title: "Board" },
  loader: ({ location }) => {
    void prefetchBoard(location.searchStr).catch(() => undefined);
  },
  component: BoardClient,
});
