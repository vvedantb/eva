import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old coordinator paths: `/projects/P/sandbox/…` → `/projects/P/eva/…`. */
export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/sandbox/$",
)({
  beforeLoad: ({ location, params }) => {
    const from = `/projects/${params.numId}/sandbox`;
    throw redirect({
      href: location.href.replace(from, `/projects/${params.numId}/eva`),
      replace: true,
    });
  },
  component: () => null,
});
