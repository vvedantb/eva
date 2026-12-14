import { createFileRoute } from "@tanstack/react-router";
import { prefetchAllAppsProjects } from "@/lib/convexPrefetch";
import { ProjectsClient } from "@/routes/_repo/$owner/$repo/projects/ProjectsClient";

export const Route = createFileRoute("/_global/projects_/board")({
  staticData: { title: "Projects" },
  loader: ({ location }) => {
    void prefetchAllAppsProjects(location.searchStr).catch(() => undefined);
  },
  component: () => <ProjectsClient view="kanban" />,
});
