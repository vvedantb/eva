import { createFileRoute } from "@tanstack/react-router";
import { ProjectsClient } from "@/routes/_repo/$owner/$repo/projects/ProjectsClient";

export const Route = createFileRoute("/_global/projects")({
  staticData: { title: "Projects" },
  component: ProjectsClient,
});
