import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old `/docs/...` links (chat history, docs, logs) open the same page under `/documents`. */
export const Route = createFileRoute("/_repo/$owner/$repo/docs/$")({
  beforeLoad: ({ params, location }) => {
    const rest = params._splat ? `/${params._splat}` : "";
    throw redirect({
      href: `/${params.owner}/${params.repo}/documents${rest}${location.searchStr}${location.hash ? `#${location.hash}` : ""}`,
      replace: true,
    });
  },
});
