import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_global/projects_/board")({
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/board",
      search: { ...search, show: "projects" },
      replace: true,
    });
  },
});
