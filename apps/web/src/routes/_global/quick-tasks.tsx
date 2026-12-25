import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_global/quick-tasks")({
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/board",
      search: { ...search, show: "sessions" },
      replace: true,
    });
  },
});
