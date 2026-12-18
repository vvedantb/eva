import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_repo/$owner/$repo/settings/env-variables/$")({
  beforeLoad: ({ params }) => {
    const [scope = "repo"] = (params._splat ?? "").split("/");
    throw redirect({
      to: "/$owner/$repo/settings/secrets/$scope",
      params: { owner: params.owner, repo: params.repo, scope: scope || "repo" },
      search: (prev) => prev,
      replace: true,
    });
  },
});
