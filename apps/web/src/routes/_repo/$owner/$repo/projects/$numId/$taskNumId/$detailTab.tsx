import { createFileRoute, redirect } from "@tanstack/react-router";
import { projectTaskPanelPathTab } from "@/lib/components/projects/projectSandboxTabs";

/**
 * A task tab's side panel tab (`/projects/P/T/<tab>`, `projectTaskPanelPathTab`).
 * Any other segment (an old `/activity` link) goes to the bare task URL.
 */
export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/$taskNumId/$detailTab",
)({
  beforeLoad: ({ params }) => {
    if (projectTaskPanelPathTab(params.detailTab) !== undefined) return;
    throw redirect({
      to: "/$owner/$repo/projects/$numId/$taskNumId",
      params: {
        owner: params.owner,
        repo: params.repo,
        numId: params.numId,
        taskNumId: params.taskNumId,
      },
      search: true,
      replace: true,
    });
  },
  component: () => null,
});
