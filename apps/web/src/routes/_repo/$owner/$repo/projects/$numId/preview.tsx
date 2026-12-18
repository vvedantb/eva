import { createFileRoute, redirect } from "@tanstack/react-router";
import { PROJECT_PREVIEW_TAB } from "@eva/shared/projectPreview";

export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/preview",
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$owner/$repo/projects/$numId/eva/$sandboxTab",
      params: { ...params, sandboxTab: PROJECT_PREVIEW_TAB },
      search: true,
      replace: true,
    });
  },
  component: () => null,
});
