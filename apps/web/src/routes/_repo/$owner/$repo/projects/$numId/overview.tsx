import { createFileRoute, redirect } from "@tanstack/react-router";

/** The Details tab's old path: `/projects/P/overview` → `/projects/P/details`. */
export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/overview",
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$owner/$repo/projects/$numId/details",
      params,
      search: true,
      replace: true,
    });
  },
  component: () => null,
});
