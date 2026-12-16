import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { useLocalStorage } from "usehooks-ts";
import { api, type Id } from "@eva/backend";
import {
  parseProjectTaskHref,
  projectDetailsPath,
  projectEvaPath,
  projectPreviewPath,
  projectTaskPath,
} from "@eva/shared";
import {
  projectLinkedTaskNumId,
  projectTaskView,
} from "@eva/shared/projectView";
import type { ChatTaskLinks } from "@/lib/components/chat/ChatTaskLinkContext";
import {
  IconBrowser,
  IconFileText,
  IconFileTextFilled,
  IconGitPullRequest,
  IconRobot,
  IconWorld,
  IconWorldFilled,
} from "@tabler/icons-react";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { requestComposerFocus } from "@/lib/components/chat/composerFocusRequest";
import { REPLIES_TAB } from "@/lib/components/chat/replies/RepliesPane";
import type { SandboxTabDescriptor } from "@/routes/_repo/$owner/$repo/sessions/_components/SandboxTabTrigger";
import {
  isProjectTaskTab,
  PROJECT_DEFAULT_SANDBOX_TAB,
  PROJECT_TASK_OPEN_TAB,
  projectEvaPanel,
  projectTaskPanelSegment,
  projectTaskTabList,
  type ProjectSandboxTab,
  type ProjectTaskTab,
} from "./projectSandboxTabs";
import {
  useProjectTaskStatus,
  type ProjectTaskListRow,
} from "./useProjectStatus";

const TASK_TAB_DESCRIPTORS: {
  [Tab in ProjectTaskTab]: SandboxTabDescriptor & { value: Tab };
} = {
  "task-preview": {
    value: "task-preview",
    label: "Preview",
    icon: { kind: "component", Icon: IconWorld, ActiveIcon: IconWorldFilled },
  },
  "task-browser": {
    value: "task-browser",
    label: "Browser",
    icon: { kind: "component", Icon: IconBrowser },
  },
  "task-review": {
    value: "task-review",
    label: "Review",
    icon: { kind: "component", Icon: IconGitPullRequest },
  },
  "task-files": {
    value: "task-files",
    label: "Files",
    icon: {
      kind: "component",
      Icon: IconFileText,
      ActiveIcon: IconFileTextFilled,
    },
  },
  "task-agents": {
    value: "task-agents",
    label: "Agents",
    icon: { kind: "component", Icon: IconRobot },
  },
  "task-replies": { ...REPLIES_TAB, value: "task-replies" },
};

/** The rail descriptors of the selected task's tabs. */
export function projectTaskRailTabs(tabs: ReadonlyArray<ProjectTaskTab>) {
  return tabs.map((tab) => TASK_TAB_DESCRIPTORS[tab]);
}

/**
 * What the project page body shows: the Details tab (`/details`), the
 * Preview tab (`/preview`, the project branch's own preview) or the
 * coordinator (Eva or a task tab beside the sandbox).
 */
export type ProjectView = "overview" | "preview" | "coordinator";

export interface ProjectTaskTabs {
  numIds: number[];
  selected: number | null;
  open: (numId: number) => void;
  openKeepingPanelTab: (numId: number) => void;
  select: (numId: number | null) => void;
  selectOverview: () => void;
  selectPreview: () => void;
  close: (numId: number) => void;
  showTab: (tab: ProjectTaskTab) => void;
  openFile: (path: string) => void;
  showPanelTab: (tab: ProjectSandboxTab) => void;
  openThread: (rootId: string) => void;
  askEva: () => void;
}

function storedTaskTabs(value: number[]): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((numId) => Number.isInteger(numId));
}

/**
 * The project's chat tabs. The URL holds only what is shown: Eva is
 * `/projects/P/eva[/<panel>]`, a task `/projects/P/T[/<panel>]`
 * (`projectTaskPath`), Details `/projects/P/details`, Preview
 * `/projects/P/preview`. A reply thread opens in
 * the shown chat's Replies tab (`?thread=`). The open task tabs are
 * a per-project list in local storage, not URL state; the selected task is
 * always in it. A task tab opens on `PROJECT_TASK_OPEN_TAB` (its Review, else
 * its default tab), except from the panel's Tasks list, which keeps the panel
 * tab (`openKeepingPanelTab`; the path names it, `projectTaskPanelSegment`).
 * Eva's tab returns to the coordinator tab it left.
 */
export function useProjectTaskTabs({
  projectId,
  basePath,
  projectPathSegment,
  selected,
  sandboxTab,
  view,
  onShowPanel,
}: {
  projectId: Id<"projects">;
  basePath: string;
  projectPathSegment: string | null;
  selected: number | null;
  sandboxTab: ProjectSandboxTab;
  view: ProjectView;
  onShowPanel: () => void;
}): ProjectTaskTabs {
  const navigate = useNavigate();
  const [stored, setStored] = useLocalStorage<number[]>(
    `eva:project-task-tabs:${projectId}`,
    [],
  );
  const numIds = projectTaskTabList(storedTaskTabs(stored), selected);
  const [coordinatorTab, setCoordinatorTab] = useState<ProjectSandboxTab>(
    PROJECT_DEFAULT_SANDBOX_TAB,
  );

  const onEva = view === "coordinator" && selected === null;
  const keepCoordinatorTab = () => {
    if (onEva && !isProjectTaskTab(sandboxTab)) setCoordinatorTab(sandboxTab);
  };

  const go = async (
    list: ReadonlyArray<number>,
    next: number | null,
    replace = false,
    taskTab: ProjectSandboxTab = PROJECT_TASK_OPEN_TAB,
  ) => {
    if (!projectPathSegment) return;
    keepCoordinatorTab();
    setStored([...list]);
    const path =
      next === null
        ? projectEvaPath(
            basePath,
            projectPathSegment,
            projectEvaPanel(coordinatorTab),
          )
        : projectTaskPath(
            basePath,
            projectPathSegment,
            next,
            projectTaskPanelSegment(taskTab),
          );
    await navigate({ to: toInternalRepoHref(path), search: true, replace });
  };

  const open = (numId: number) => {
    void go(projectTaskTabList([...numIds, numId], numId), numId);
    onShowPanel();
  };

  const openKeepingPanelTab = (numId: number) => {
    void go(
      projectTaskTabList([...numIds, numId], numId),
      numId,
      false,
      sandboxTab,
    );
  };

  const select = (numId: number | null) => {
    if (view === "coordinator" && numId === selected) return;
    void go(numIds, numId);
  };

  const selectFixedTab = (
    target: Exclude<ProjectView, "coordinator">,
    path: (basePath: string, projectNumId: string) => string,
  ) => {
    if (!projectPathSegment || view === target) return;
    keepCoordinatorTab();
    setStored(numIds);
    void navigate({
      to: toInternalRepoHref(path(basePath, projectPathSegment)),
      search: true,
    });
  };
  const selectOverview = () => selectFixedTab("overview", projectDetailsPath);
  const selectPreview = () => selectFixedTab("preview", projectPreviewPath);

  const askEva = () => {
    if (onEva) {
      requestComposerFocus();
      return;
    }
    void go(numIds, null).then(requestComposerFocus);
  };

  const close = (numId: number) => {
    const rest = numIds.filter((id) => id !== numId);
    if (numId !== selected) {
      setStored(rest);
      return;
    }
    const index = numIds.indexOf(numId);
    void go(rest, index > 0 ? numIds[index - 1] : null, true);
  };

  const showPanelTab = (tab: ProjectSandboxTab, file?: string) => {
    if (!projectPathSegment) return;
    const path =
      selected !== null && (tab === "tasks" || isProjectTaskTab(tab))
        ? projectTaskPath(
            basePath,
            projectPathSegment,
            selected,
            projectTaskPanelSegment(tab),
          )
        : projectEvaPath(basePath, projectPathSegment, projectEvaPanel(tab));
    void navigate({
      to: toInternalRepoHref(path),
      search: file === undefined ? true : (prev) => ({ ...prev, file }),
    });
  };

  const showTab = (tab: ProjectTaskTab) => {
    showPanelTab(tab);
    onShowPanel();
  };

  const openFile = (path: string) => {
    showPanelTab("task-files", path);
    onShowPanel();
  };

  const openThread = (rootId: string) => {
    if (!projectPathSegment) return;
    const path =
      selected === null
        ? projectEvaPath(basePath, projectPathSegment, "replies")
        : projectTaskPath(
            basePath,
            projectPathSegment,
            selected,
            projectTaskPanelSegment("task-replies"),
          );
    void navigate({
      to: toInternalRepoHref(path),
      search: (prev) => ({ ...prev, thread: rootId }),
    });
    onShowPanel();
  };

  return {
    numIds,
    selected,
    open,
    openKeepingPanelTab,
    select,
    selectOverview,
    selectPreview,
    close,
    showTab,
    openFile,
    showPanelTab,
    openThread,
    askEva,
  };
}

/** One task tab: its row and whether the task works now. */
export interface ProjectTaskTabRow {
  numId: number;
  row: ProjectTaskListRow;
  running: boolean;
}

/**
 * The open task tabs' rows, from the lists the Tasks tab already loads
 * (archived ones too). A task not in this project, or one the reader cannot
 * open, has no tab.
 */
export function useProjectTaskTabRows(
  projectId: Id<"projects">,
  repoId: Id<"githubRepos">,
  tabs: Pick<ProjectTaskTabs, "numIds" | "selected">,
) {
  const { tasks, failedTaskIds } = useProjectTaskStatus(projectId, repoId);
  const archivedTasks = useQuery(
    api.agentTasks.listByProject,
    tabs.numIds.length === 0 ? "skip" : { projectId, archived: true },
  );
  const loading =
    tabs.numIds.length > 0 &&
    (tasks === undefined || archivedTasks === undefined);
  const working = new Set(
    (tasks ?? [])
      .filter(
        (row) =>
          projectTaskView(row, failedTaskIds.has(row._id)).displayStatus ===
          "working",
      )
      .map((row) => row._id),
  );
  const byNumId = new Map<number, ProjectTaskListRow>();
  for (const row of [...(tasks ?? []), ...(archivedTasks ?? [])]) {
    if (row.numId !== undefined && row.locked !== true) {
      byNumId.set(row.numId, row);
    }
  }
  const rows: ProjectTaskTabRow[] = tabs.numIds.flatMap((numId) => {
    const row = byNumId.get(numId);
    return row ? [{ numId, row, running: working.has(row._id) }] : [];
  });
  return {
    rows,
    selectedRow:
      tabs.selected === null ? undefined : byNumId.get(tabs.selected),
    selectedLoading: tabs.selected !== null && loading,
  };
}

export type ProjectTaskTabRows = ReturnType<typeof useProjectTaskTabRows>;

/**
 * The coordinator chat's task links: a link to one of the project's tasks
 * (archived ones too; a quick task link or this project's task URL) opens it
 * as a chat tab, as a Tasks panel row does.
 */
export function useProjectChatTaskLinks(
  projectId: Id<"projects">,
  projectPath: string | null,
  repoId: Id<"githubRepos">,
  taskTabs: Pick<ProjectTaskTabs, "openKeepingPanelTab">,
): ChatTaskLinks {
  const { tasks } = useProjectTaskStatus(projectId, repoId);
  const archivedTasks = useQuery(api.agentTasks.listByProject, {
    projectId,
    archived: true,
  });
  const rows = [...(tasks ?? []), ...(archivedTasks ?? [])];
  return {
    taskNumId: (taskId) => projectLinkedTaskNumId(rows, taskId),
    projectTaskNumId: (href) => {
      const origin = window.location.origin;
      if (projectPath === null || !URL.canParse(href, origin)) return undefined;
      const url = new URL(href, origin);
      if (url.origin !== origin) return undefined;
      if (!url.pathname.startsWith(`${projectPath}/`)) return undefined;
      return parseProjectTaskHref(`${url.pathname}${url.search}`)?.taskNumId;
    },
    openTask: taskTabs.openKeepingPanelTab,
  };
}
