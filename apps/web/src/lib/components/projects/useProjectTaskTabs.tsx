import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { useLocalStorage } from "usehooks-ts";
import { api, type Id } from "@eva/backend";
import {
  parseProjectTaskHref,
  projectDetailsPath,
  projectEvaPath,
  projectTaskPath,
} from "@eva/shared";
import {
  projectLinkedTaskNumId,
  projectTaskView,
} from "@eva/shared/projectView";
import {
  needsLegacyTaskLookup,
  projectHasSession,
} from "@eva/shared/workRoute";
import type { ChatTaskLinks } from "@/lib/components/chat/ChatTaskLinkContext";
import {
  IconBrowser,
  IconFileText,
  IconFileTextFilled,
  IconGitPullRequest,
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
  projectEvaPanel,
  projectTaskPanelSegment,
  projectTaskTabList,
  projectTaskTabsTransition,
  type ProjectSandboxTab,
  type ProjectTaskTab,
  type ProjectTaskTabsAction,
  type ProjectView,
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
  "task-replies": { ...REPLIES_TAB, value: "task-replies" },
};

export function projectTaskRailTab(tab: ProjectTaskTab) {
  return TASK_TAB_DESCRIPTORS[tab];
}

export interface ProjectTaskTabs {
  numIds: number[];
  selected: number | null;
  open: (numId: number) => void;
  openKeepingPanelTab: (numId: number) => void;
  select: (numId: number | null) => void;
  selectOverview: () => void;
  close: (numId: number) => void;
  showTab: (tab: ProjectSandboxTab) => void;
  revealPanel: () => void;
  openFile: (path: string) => void;
  showPanelTab: (tab: ProjectSandboxTab) => void;
  openThread: (rootId: string) => void;
  askEva: () => void;
}

function storedTaskTabs(value: number[]): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((numId) => Number.isInteger(numId));
}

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
    `eva:project-session-tabs:${projectId}`,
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

  const apply = async (action: ProjectTaskTabsAction) => {
    const step = projectTaskTabsTransition(
      { tabs: numIds, selected, view, panelTab: sandboxTab },
      action,
    );
    if (step.kind === "none") return;
    if (step.kind === "store") {
      setStored(step.tabs);
      return;
    }
    if (!projectPathSegment) return;
    keepCoordinatorTab();
    setStored(step.tabs);
    const path =
      step.target.kind === "eva"
        ? projectEvaPath(
            basePath,
            projectPathSegment,
            projectEvaPanel(coordinatorTab),
          )
        : projectTaskPath(
            basePath,
            projectPathSegment,
            step.target.numId,
            projectTaskPanelSegment(step.target.panelTab),
          );
    await navigate({
      to: toInternalRepoHref(path),
      search: true,
      replace: step.replace,
    });
  };

  const open = (numId: number) => {
    void apply({ type: "open", numId });
    onShowPanel();
  };

  const openKeepingPanelTab = (numId: number) => {
    void apply({ type: "openFromTasksList", numId });
  };

  const select = (numId: number | null) => {
    void apply({ type: "select", numId });
  };

  const selectOverview = () => {
    if (!projectPathSegment || view === "overview") return;
    keepCoordinatorTab();
    setStored(numIds);
    void navigate({
      to: toInternalRepoHref(projectDetailsPath(basePath, projectPathSegment)),
      search: true,
    });
  };

  const askEva = () => {
    if (onEva) {
      requestComposerFocus();
      return;
    }
    void apply({ type: "select", numId: null }).then(requestComposerFocus);
  };

  const close = (numId: number) => {
    void apply({ type: "close", numId });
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

  const showTab = (tab: ProjectSandboxTab) => {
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
    close,
    showTab,
    revealPanel: onShowPanel,
    openFile,
    showPanelTab,
    openThread,
    askEva,
  };
}

export interface ProjectTaskTabRow {
  numId: number;
  row: ProjectTaskListRow;
  running: boolean;
}

export function useProjectTaskTabRows(
  projectId: Id<"projects">,
  repoId: Id<"githubRepos">,
  tabs: Pick<ProjectTaskTabs, "numIds" | "selected">,
) {
  const { tasks, failedTaskIds } = useProjectTaskStatus(projectId, repoId);
  const archivedTasks = useQuery(
    api.sessions.listByProject,
    tabs.numIds.length === 0 ? "skip" : { projectId, archived: true },
  );
  const loading =
    tabs.numIds.length > 0 &&
    (tasks === undefined || archivedTasks === undefined);
  const selectedInProject =
    tabs.selected === null
      ? undefined
      : projectHasSession(
          loading ? undefined : [...(tasks ?? []), ...(archivedTasks ?? [])],
          tabs.selected,
        );
  const selectedLegacy = useQuery(
    api.sessions.legacyTaskPage,
    tabs.selected !== null && needsLegacyTaskLookup(selectedInProject)
      ? { repoId, taskNumber: tabs.selected }
      : "skip",
  );
  const working = new Set(
    (tasks ?? [])
      .filter((row) => projectTaskView(row, failedTaskIds.has(row._id)).running)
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
    selectedInProject,
    selectedLegacy,
  };
}

export type ProjectTaskTabRows = ReturnType<typeof useProjectTaskTabRows>;

export function useProjectChatTaskLinks(
  projectId: Id<"projects">,
  projectPath: string | null,
  repoId: Id<"githubRepos">,
  taskTabs: Pick<ProjectTaskTabs, "openKeepingPanelTab">,
): ChatTaskLinks {
  const { tasks } = useProjectTaskStatus(projectId, repoId);
  const archivedTasks = useQuery(api.sessions.listByProject, {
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
