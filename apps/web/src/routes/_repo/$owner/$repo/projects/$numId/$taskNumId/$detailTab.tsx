import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  projectTaskPanelFromSegment,
  projectTaskPanelSegment,
} from "@/lib/components/projects/projectSandboxTabs";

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
