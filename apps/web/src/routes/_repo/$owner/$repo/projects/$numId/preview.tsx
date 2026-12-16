import { createFileRoute, redirect } from "@tanstack/react-router";
import { PROJECT_PREVIEW_TAB } from "@eva/shared/projectPreview";

/**
 * The Preview tab's old path: `/projects/P/preview` → the coordinator panel's
 * Preview tab, `/projects/P/eva/preview`.
 */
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
