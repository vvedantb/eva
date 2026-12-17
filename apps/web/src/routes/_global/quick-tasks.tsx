import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old cross-app Quick Tasks page: quick tasks are sessions now. */
export const Route = createFileRoute("/_global/quick-tasks")({
  beforeLoad: () => {
    throw redirect({ to: "/sessions/board", search: true, replace: true });
  },
});
