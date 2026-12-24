import { api, type Id } from "@eva/backend";
import { archiveCopy, entityHref, projectTaskPath, repoBasePath } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { SESSION_BOARD_COPY } from "@eva/shared/sessionBoard";
import {
  IconArrowMoveRight,
  IconClipboard,
  IconFolder,
  IconLayoutKanban,
  IconLink,
  IconPlayerPlay,
  IconSquareCheck,
  IconTrash,
} from "@tabler/icons-react-native";
import { ConfirmDialog, SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Text, type TextStyle } from "react-native";
import { WEB_URL } from "@/config";
import { TaskStatusRows } from "@/quickTasks/OptionChips";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { useSessionBoardAction } from "@/sessions/useSessionBoardAction";
import { useScheme } from "@/ui/theme";

type QuickTask = Pick<
  FunctionReturnType<typeof api.sessions.listBoardPage>["page"][number],
  "_id" | "deletedAt" | "numId" | "projectId" | "repoId" | "workStatus" | "title" | "userId" | "createdBy" | "personal"
>;
type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];
type Project = FunctionReturnType<typeof api.projects.list>[number];
type Page = "root" | "status" | "project" | "move";

function taskWebPath(repo: Repo, task: QuickTask, project: Project | undefined): string {
  return project?.numId !== undefined && task.numId !== undefined
    ? projectTaskPath(repoBasePath(repo), project.numId, task.numId)
    : entityHref("session", repo, task.numId);
}

export function useQuickTaskActions({
  repos,
  projects,
  onSelect,
}: {
  repos: readonly Repo[];
  projects: Project[] | undefined;
  onSelect?: (task: QuickTask) => void;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const [target, setTarget] = useState<QuickTask | null>(null);
  const [page, setPage] = useState<Page>("root");
  const [archiveTarget, setArchiveTarget] = useState<QuickTask | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ task: QuickTask; repoId: Id<"githubRepos">; name: string } | null>(null);
  const codebases = useQuery(api.githubRepos.listGroupedByCodebase, {});
  const runFacts = useQuery(api.sessions.getRunFacts, target ? { sessionId: target._id } : "skip");
  const updateStatus = useMutation(api.sessions.updateStatus);
  const updateTask = useMutation(api.sessions.updateWork);
  const startExecution = useMutation(api.sessions.startExecution);
  const archiveTask = useMutation(api.sessions.deleteWork);
  const unarchiveTask = useMutation(api.sessions.restoreWork);
  const { boardActionOf, runBoardAction } = useSessionBoardAction();
  const copy = archiveCopy("task");

  const close = () => {
    setTarget(null);
    setPage("root");
  };
  const act = (run: () => Promise<unknown>, failure: string) => {
    close();
    run().catch(() => toast.error(failure));
  };
  const unarchive = (sessionId: Id<"sessions">) => {
    unarchiveTask({ id: sessionId }).catch(() => toast.error(copy.unarchiveFailed, { id: "task-unarchive" }));
  };
  const archive = (sessionId: Id<"sessions">) => {
    archiveTask({ id: sessionId }).then(
      () => {
        toast.success(copy.archived, {
          id: "task-archive",
          action: { label: "Undo", onPress: () => unarchive(sessionId) },
        });
      },
      () => toast.error(copy.archiveFailed, { id: "task-archive" }),
    );
  };

  const repoOf = (task: QuickTask) => repos.find((repo) => repo._id === task.repoId);
  const moveTargets = (task: QuickTask) => (codebases ?? []).flatMap((codebase) =>
    codebase.apps
      .filter((app) => app._id !== task.repoId)
      .map((app) => ({
        repoId: app._id,
        name: codebase.isMonorepo ? `${codebase.displayName}/${app.appName}` : codebase.displayName,
      })),
  );

  const copyRows = (task: QuickTask) => (
    <>
      <SheetRow
        icon={IconClipboard}
        title="Copy title"
        onPress={() => {
          close();
          void Clipboard.setStringAsync(task.title);
        }}
      />
      <SheetRow
        icon={IconLink}
        title="Copy task link"
        onPress={() => {
          close();
          const repo = repoOf(task);
          const project = projects?.find((entry) => entry._id === task.projectId);
          if (repo) void Clipboard.setStringAsync(`${WEB_URL}${taskWebPath(repo, task, project)}`);
        }}
      />
    </>
  );

  const body = (task: QuickTask) => {
    const canRun = (task.workStatus === "todo" && runFacts?.hasRuns === false) || task.workStatus === "in_progress";
    switch (page) {
      case "root":
        if (task.deletedAt !== undefined) {
          return (
            <>
              {onSelect ? (
                <>
                  <SheetRow
                    icon={IconSquareCheck}
                    title="Select"
                    onPress={() => {
                      close();
                      onSelect(task);
                    }}
                  />
                  <MenuDivider />
                </>
              ) : null}
              {copyRows(task)}
            </>
          );
        }
        return (
          <>
            {onSelect ? (
              <>
                <SheetRow
                  icon={IconSquareCheck}
                  title="Select"
                  onPress={() => {
                    close();
                    onSelect(task);
                  }}
                />
                <MenuDivider />
              </>
            ) : null}
            {task.projectId === undefined ? (
              <SheetRow
                icon={IconPlayerPlay}
                title="Run Eva"
                disabled={!canRun}
                onPress={() => act(() => startExecution({ id: task._id }), "Couldn't start task")}
              />
            ) : null}
            {task.projectId === undefined ? <MenuDivider /> : null}
            {task.workStatus !== "draft" ? (
              <SubmenuRow icon={statusAppearance(task.workStatus, scheme).icon} title="Status" onPress={() => setPage("status")} />
            ) : null}
            <SubmenuRow icon={IconFolder} title="Project" onPress={() => setPage("project")} />
            {moveTargets(task).length > 0 ? (
              <SubmenuRow icon={IconArrowMoveRight} title="Move to codebase" onPress={() => setPage("move")} />
            ) : null}
            <MenuDivider />
            {copyRows(task)}
            <MenuDivider />
            {boardActionOf(task) === "remove" ? (
              <SheetRow
                icon={IconLayoutKanban}
                title={SESSION_BOARD_COPY.remove.label}
                onPress={() => {
                  close();
                  void runBoardAction("remove", task._id);
                }}
              />
            ) : null}
            <SheetRow
              icon={IconTrash}
              title={copy.label}
              onPress={() => {
                close();
                setArchiveTarget(task);
              }}
            />
          </>
        );
      case "status":
        return (
          <TaskStatusRows
            value={task.workStatus}
            onPick={(status) => act(() => updateStatus({ id: task._id, status }), "Couldn't change the status")}
          />
        );
      case "project":
        return (
          <>
            <SheetRow
              title="No project"
              active={task.projectId === undefined}
              onPress={() => act(() => updateTask({ id: task._id, projectId: null }), "Couldn't change the project")}
            />
            {(projects ?? []).filter((project) => project.repoId === task.repoId).map((project) => (
              <SheetRow
                key={project._id}
                icon={IconFolder}
                title={project.title}
                active={task.projectId === project._id}
                onPress={() => act(() => updateTask({ id: task._id, projectId: project._id }), "Couldn't change the project")}
              />
            ))}
          </>
        );
      case "move":
        return moveTargets(task).map((app) => (
          <SheetRow
            key={app.repoId}
            title={app.name}
            onPress={() => {
              close();
              setMoveTarget({ task, ...app });
            }}
          />
        ));
    }
  };

  const titles: Record<Page, string> = {
    root: target?.title ?? "",
    status: "Status",
    project: "Project",
    move: "Move to codebase",
  };
  const strong: TextStyle = { fontWeight: "500", color: theme.foreground };
  const strongClass = "font-instrument-sans-medium";

  const dialogs = (
    <>
      <MenuSheet
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={titles[page]}
        onBack={page === "root" ? undefined : () => setPage("root")}
      >
        {target ? body(target) : null}
      </MenuSheet>
      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
        title={copy.confirmTitle}
        description={<Text className={strongClass} style={strong}>{archiveTarget?.title}</Text>}
        confirmLabel={copy.label}
        onConfirm={() => {
          if (archiveTarget) archive(archiveTarget._id);
        }}
      />
      <ConfirmDialog
        open={moveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
        title="Move Task"
        description={
          <>
            Move <Text className={strongClass} style={strong}>{moveTarget?.task.title}</Text> to <Text className={strongClass} style={strong}>{moveTarget?.name}</Text>? The
            task will appear in the other app's quick tasks.
          </>
        }
        confirmLabel="Move"
        onConfirm={() => {
          if (!moveTarget) return;
          updateTask({ id: moveTarget.task._id, repoId: moveTarget.repoId }).catch(() =>
            toast.error("Could not move the task. Try again."),
          );
        }}
      />
    </>
  );

  return {
    openSheet: (task: QuickTask) => {
      setPage("root");
      setTarget(task);
    },
    unarchive,
    dialogs,
  };
}
