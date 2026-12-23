import { createFileRoute, redirect } from "@tanstack/react-router";
import { PROJECT_DETAILS_TAB } from "@/lib/components/projects/projectSandboxTabs";

export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/overview",
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$owner/$repo/projects/$numId/eva/$sandboxTab",
      params: { ...params, sandboxTab: PROJECT_DETAILS_TAB },
      search: true,
      replace: true,
    });
  },
  component: () => null,
});
