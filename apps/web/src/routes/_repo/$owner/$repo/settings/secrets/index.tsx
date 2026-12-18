import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/_repo/$owner/$repo/settings/secrets/",
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$owner/$repo/settings/secrets/$scope",
      params: {
        owner: params.owner,
        repo: params.repo,
        scope: "repo",
      },
    });
  },
});
