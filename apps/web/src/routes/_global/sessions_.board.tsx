import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_global/sessions_/board")({
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/board",
      search: { ...search, show: "sessions" },
      replace: true,
    });
  },
});
