import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old coordinator paths: `/projects/P/sandbox/…` → `/projects/P/eva/…`. */
export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/sandbox/$",
)({
  beforeLoad: ({ location, params }) => {
    const from = `/projects/${params.numId}/sandbox`;
    throw redirect({
      to: location.pathname.replace(from, `/projects/${params.numId}/eva`),
      search: true,
      replace: true,
    });
  },
  component: () => null,
});
