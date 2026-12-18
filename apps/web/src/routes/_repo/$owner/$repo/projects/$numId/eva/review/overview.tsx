import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/eva/review/overview",
)({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: "/$owner/$repo/projects/$numId/eva/review/summary",
      params,
      search,
      replace: true,
    });
  },
});
