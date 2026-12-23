import type { ReactNode } from "react";
import type { Id } from "@eva/backend";
import { SidePanelTabs, useMediaQuery } from "@vvedantb/ui";
import { SandboxPanelFrame } from "@/lib/components/sandbox/SandboxPanelFrame";
import { useSandboxRailLabels } from "@/lib/components/sandbox/useSandboxRailLabels";
import { SandboxTabTrigger } from "@/routes/_repo/$owner/$repo/sessions/_components/SandboxTabTrigger";
import { ProjectTasksPanel } from "./ProjectTasksPanel";
import { PROJECT_DETAILS_RAIL_TAB, projectTasksRailTab } from "./projectRailTabs";
import {
  isProjectSandboxTab,
  PROJECT_DETAILS_TAB,
  type ProjectSandboxTab,
} from "./projectSandboxTabs";
import { useProjectTaskStatus } from "./useProjectStatus";

/** The right panel of a project whose Eva chat has not started, so there is no sandbox to show yet. */
export function ProjectStarterPanel({
  projectId,
  repoId,
  details,
  taskSelected,
  sandboxTab,
  collapsed,
  onToggle,
  openTaskIds,
  onOpenTask,
  onSelectTab,
}: {
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  details: ReactNode;
  taskSelected: boolean;
  sandboxTab: ProjectSandboxTab;
  collapsed: boolean;
  onToggle: () => void;
  openTaskIds: ReadonlySet<string>;
  onOpenTask: (taskNumId: number) => void;
  onSelectTab: (tab: ProjectSandboxTab) => void;
}) {
  const { status } = useProjectTaskStatus(projectId, repoId);
  const { showLabels } = useSandboxRailLabels();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const tasksTab = projectTasksRailTab(status?.counts.blocked ?? 0);
  const tabs = taskSelected ? [tasksTab] : [tasksTab, PROJECT_DETAILS_RAIL_TAB];
  const showDetails = !taskSelected && sandboxTab === PROJECT_DETAILS_TAB;
  return (
    <SandboxPanelFrame
      collapsed={collapsed}
      tabBar={
        <SidePanelTabs.Rail labelled={showLabels}>
          <SidePanelTabs.List
            value={showDetails ? PROJECT_DETAILS_TAB : "tasks"}
            onValueChange={(tab) => {
              if (isProjectSandboxTab(tab)) onSelectTab(tab);
              if (collapsed) onToggle();
            }}
            labelled={showLabels}
          >
            {tabs.map((tab) => (
              <SandboxTabTrigger
                key={tab.value}
                tab={tab}
                layout={isMobile ? "row" : showLabels ? "stacked" : "icon"}
                onReselect={isMobile ? undefined : onToggle}
              />
            ))}
          </SidePanelTabs.List>
        </SidePanelTabs.Rail>
      }
    >
      {showDetails ? (
        details
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <ProjectTasksPanel
            projectId={projectId}
            repoId={repoId}
            openTaskIds={openTaskIds}
            onOpenTask={onOpenTask}
          />
        </div>
      )}
    </SandboxPanelFrame>
  );
}
