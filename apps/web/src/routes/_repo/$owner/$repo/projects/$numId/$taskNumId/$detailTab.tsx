import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  projectTaskPanelFromSegment,
  projectTaskPanelSegment,
} from "@/lib/components/projects/projectSandboxTabs";

/**
 * A task tab's side panel tab (`/projects/P/T/<panel>`,
 * `projectTaskPanelSegment`). An older `task-…` segment goes to its short
 * form; the open tab (`review`) and any other segment (an old `/activity`
 * link) go to the bare task URL.
 */
export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/$taskNumId/$detailTab",
)({
  beforeLoad: ({ params }) => {
    const tab = projectTaskPanelFromSegment(params.detailTab);
    const segment = tab === undefined ? undefined : projectTaskPanelSegment(tab);
    if (segment === params.detailTab) return;
    const taskParams = {
      owner: params.owner,
      repo: params.repo,
      numId: params.numId,
      taskNumId: params.taskNumId,
    };
    if (segment !== undefined) {
      throw redirect({
        to: "/$owner/$repo/projects/$numId/$taskNumId/$detailTab",
        params: { ...taskParams, detailTab: segment },
        search: true,
        replace: true,
      });
    }
    throw redirect({
      to: "/$owner/$repo/projects/$numId/$taskNumId",
      params: taskParams,
      search: true,
      replace: true,
    });
  },
  component: () => null,
});
