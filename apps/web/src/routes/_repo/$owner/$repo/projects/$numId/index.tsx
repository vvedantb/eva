import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_repo/$owner/$repo/projects/$numId/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$owner/$repo/projects/$numId/eva",
      params,
      search: true,
      replace: true,
    });
  },
  component: () => null,
});
