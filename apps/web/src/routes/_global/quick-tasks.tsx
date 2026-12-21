import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_global/quick-tasks")({
  beforeLoad: () => {
    throw redirect({ to: "/sessions/board", search: true, replace: true });
  },
});
