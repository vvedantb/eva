import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_repo/$owner/$repo/docs/$")({
  beforeLoad: ({ params }) => {
    const { owner, repo } = params;
    const [numId, docTab] = (params._splat ?? "").split("/");
    if (!numId) {
      throw redirect({
        to: "/$owner/$repo/documents",
        params: { owner, repo },
        search: (prev) => prev,
        replace: true,
      });
    }
    if (!docTab) {
      throw redirect({
        to: "/$owner/$repo/documents/$numId",
        params: { owner, repo, numId },
        search: (prev) => prev,
        replace: true,
      });
    }
    throw redirect({
      to: "/$owner/$repo/documents/$numId/$docTab",
      params: { owner, repo, numId, docTab },
      search: (prev) => prev,
      replace: true,
    });
  },
});
