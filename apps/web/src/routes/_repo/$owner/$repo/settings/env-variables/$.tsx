import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old `/settings/env-variables/...` links open the same page under `/settings/secrets`. */
export const Route = createFileRoute("/_repo/$owner/$repo/settings/env-variables/$")({
  beforeLoad: ({ params, location }) => {
    const rest = params._splat ? `/${params._splat}` : "";
    throw redirect({
      href: `/${params.owner}/${params.repo}/settings/secrets${rest}${location.searchStr}${location.hash ? `#${location.hash}` : ""}`,
      replace: true,
    });
  },
});
