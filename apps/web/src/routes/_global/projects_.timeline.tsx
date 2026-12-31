import { createFileRoute } from "@tanstack/react-router";
import { prefetchAllAppsProjects } from "@/lib/convexPrefetch";
import { ProjectsTimelineClient } from "@/routes/_repo/$owner/$repo/projects/ProjectsTimelineClient";

export const Route = createFileRoute("/_global/projects_/timeline")({
  staticData: { title: "Timeline" },
  loader: ({ location }) => {
    void prefetchAllAppsProjects(location.searchStr).catch(() => undefined);
  },
  component: ProjectsTimelineClient,
});
