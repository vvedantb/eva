import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@vvedantb/ui";
import { IconLayoutKanban } from "@tabler/icons-react";

export const Route = createFileRoute("/_global/projects")({
  staticData: { title: "Projects" },
  component: ProjectsListLanding,
});

function ProjectsListLanding() {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <EmptyState.Root>
        <EmptyState.Icon icon={IconLayoutKanban} size={28} />
        <EmptyState.Title>Select a project</EmptyState.Title>
      </EmptyState.Root>
    </div>
  );
}
