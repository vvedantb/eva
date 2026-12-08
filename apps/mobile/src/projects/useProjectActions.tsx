import { api, type Id } from "@eva/backend";
import {
  PROJECT_MENU_LABELS,
  archiveCopy,
  entityHref,
  projectCompletedCopy,
  projectCopyActions,
  projectMenuActions,
  readableServerError,
  type ProjectCopyAction,
  type ProjectMenuAction,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconArrowBackUp,
  IconCheck,
  IconClipboard,
  IconCopy,
  IconGitBranch,
  IconLink,
  IconPencil,
  IconSparkles,
  IconTrash,
  IconUserPlus,
} from "@tabler/icons-react-native";
import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SheetRow,
  MenuDivider,
  MenuSheet,
  SubmenuRow,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import * as Clipboard from "expo-clipboard";
import { Fragment, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Text, type TextInput } from "react-native";
import { WEB_URL } from "@/config";
import { userLabel } from "@/quickTasks/QuickTaskListOptions";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

/** The project fields the menu reads: a `projects.list` row or a `projects.get` result. */
export interface ProjectMenuTarget {
  _id: Id<"projects">;
  repoId: Id<"githubRepos">;
  title: string;
  numId?: number;
  projectLead?: Id<"users">;
  branchName?: string;
  archivedAt?: number;
  completedAt?: number;
}

type Page = "root" | "lead" | "copy";

/**
 * The web project menu (`ProjectCardMenuItems`) on the phone: a long press
 * on a row, or the project header "…", opens it as a bottom sheet
 * (`openSheet`). The rows are the shared `projectMenuActions`, with a page per
 * web submenu: Rename (the web Rename dialog), Regenerate title, Project Lead,
 * Mark as Done or Reopen, then Copy (Title, Link, Branch name), then Delete. Delete asks first, with
 * the web `ProjectArchiveDialog`, then offers Undo in its toast; `onArchived`
 * runs after. A refusal (a child task runs) toasts its reason. A deleted
 * project offers only Copy.
 * The rest act at once. Writes are the web mutations. Render `dialogs` once.
 * Not here from the web menu: Edit details, Open in new tab and the PR submenus.
 */
export function useProjectActions({
  repos,
  users,
  onArchived,
  extraRows,
}: {
  extraRows?: (close: () => void) => ReactNode;
  repos: readonly { _id: Id<"githubRepos">; owner: string; name: string; rootDirectory?: string }[];
  users: User[] | undefined;
  onArchived?: () => void;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const [target, setTarget] = useState<ProjectMenuTarget | null>(null);
  const [page, setPage] = useState<Page>("root");
  const [archiveTarget, setArchiveTarget] = useState<ProjectMenuTarget | null>(null);
  const currentUserId = useQuery(api.auth.me, {});
  const updateProject = useMutation(api.projects.update);
  const archiveProject = useMutation(api.projects.archive);
  const unarchiveProject = useMutation(api.projects.unarchive);
  const setCompleted = useMutation(api.projects.setCompleted);
  const regenerateTitle = useAction(api.textGen.regenerateProjectTitle);
  const [renameTarget, setRenameTarget] = useState<ProjectMenuTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const renameInput = useRef<ComponentRef<typeof TextInput>>(null);
  const archiveText = archiveCopy("project");

  const close = () => {
    setTarget(null);
    setPage("root");
  };
  const act = (run: () => Promise<unknown>, failure: string) => {
    close();
    run().catch(() => toast.error(failure));
  };
  const copy = (text: string, success?: string) => {
    close();
    void Clipboard.setStringAsync(text).then(() => {
      if (success) toast.success(success);
    });
  };

  const unarchive = (projectId: Id<"projects">) => {
    unarchiveProject({ id: projectId }).then(
      () => toast.success(archiveText.unarchived, { id: "project-unarchive" }),
      () => toast.error(archiveText.unarchiveFailed, { id: "project-unarchive" }),
    );
  };
  const archive = (projectId: Id<"projects">) => {
    archiveProject({ id: projectId }).then(
      () => {
        toast.success(archiveText.archived, {
          id: "project-archive",
          action: { label: "Undo", onPress: () => unarchive(projectId) },
        });
        onArchived?.();
      },
      (error: Error) => toast.error(readableServerError(error, archiveText.archiveFailed), { id: "project-archive" }),
    );
  };

  const setDone = (projectId: Id<"projects">, completed: boolean) => {
    close();
    const copy = projectCompletedCopy(completed);
    setCompleted({ id: projectId, completed }).then(
      () => toast.success(copy.success, { id: "project-completed" }),
      (error: Error) => toast.error(readableServerError(error, copy.failure), { id: "project-completed" }),
    );
  };

  const repoOf = (project: ProjectMenuTarget) => repos.find((repo) => repo._id === project.repoId);
  const labels = PROJECT_MENU_LABELS;

  const saveRename = async () => {
    const title = renameValue.trim();
    if (!renameTarget || !title || isRenaming) return;
    setIsRenaming(true);
    try {
      await updateProject({ id: renameTarget._id, title });
      toast.success("Project renamed", { id: "project-rename" });
      setRenameTarget(null);
    } catch {
      toast.error("Couldn't rename project", { id: "project-rename" });
    }
    setIsRenaming(false);
  };

  const rootRow = (action: ProjectMenuAction, project: ProjectMenuTarget) => {
    switch (action) {
      case "rename":
        return (
          <SheetRow
            key={action}
            icon={IconPencil}
            title={labels.rename}
            onPress={() => {
              close();
              setRenameValue(project.title);
              setRenameTarget(project);
            }}
          />
        );
      case "regenerateTitle":
        return (
          <SheetRow
            key={action}
            icon={IconSparkles}
            title={labels.regenerateTitle}
            onPress={() => {
              close();
              toast.loading("Regenerating title…", { id: "project-regenerate-title" });
              regenerateTitle({ projectId: project._id }).then(
                () => toast.success("Title updated", { id: "project-regenerate-title" }),
                (error: Error) =>
                  toast.error(readableServerError(error, "Couldn't regenerate title"), { id: "project-regenerate-title" }),
              );
            }}
          />
        );
      case "projectLead":
        return <SubmenuRow key={action} icon={IconUserPlus} title={labels.projectLead} onPress={() => setPage("lead")} />;
      case "markDone":
        return <SheetRow key={action} icon={IconCheck} title={labels.markDone} onPress={() => setDone(project._id, true)} />;
      case "reopen":
        return <SheetRow key={action} icon={IconArrowBackUp} title={labels.reopen} onPress={() => setDone(project._id, false)} />;
      case "copy":
        return <SubmenuRow key={action} icon={IconCopy} title={labels.copy} onPress={() => setPage("copy")} />;
      case "archive":
        return (
          <SheetRow
            key={action}
            icon={IconTrash}
            title={labels.archive}
            onPress={() => {
              close();
              setArchiveTarget(project);
            }}
          />
        );
    }
  };

  const copyRow = (action: ProjectCopyAction, project: ProjectMenuTarget) => {
    switch (action) {
      case "copyTitle":
        return <SheetRow key={action} icon={IconClipboard} title={labels.copyTitle} onPress={() => copy(project.title)} />;
      case "copyLink":
        return (
          <SheetRow
            key={action}
            icon={IconLink}
            title={labels.copyLink}
            onPress={() => {
              const repo = repoOf(project);
              if (repo) copy(`${WEB_URL}${entityHref("project", repo, project.numId)}`);
            }}
          />
        );
      case "copyBranchName":
        return (
          <SheetRow
            key={action}
            icon={IconGitBranch}
            title={labels.copyBranchName}
            onPress={() => copy(project.branchName ?? "", "Branch name copied")}
          />
        );
    }
  };

  const body = (project: ProjectMenuTarget) => {
    switch (page) {
      case "root":
        return (
          <>
            {project.archivedAt === undefined ? extraRows?.(close) : null}
            {projectMenuActions({
              archived: project.archivedAt !== undefined,
              completed: project.completedAt !== undefined,
            }).map((group, index) => (
              <Fragment key={group.join()}>
                {index > 0 ? <MenuDivider /> : null}
                {group.map((action) => rootRow(action, project))}
              </Fragment>
            ))}
          </>
        );
      case "lead":
        return (
          <>
            {currentUserId ? (
              <>
                <SheetRow
                  title="Set myself as lead"
                  active={project.projectLead === currentUserId}
                  onPress={() => act(() => updateProject({ id: project._id, projectLead: currentUserId }), "Couldn't set the lead")}
                />
                <MenuDivider />
              </>
            ) : null}
            <SheetRow
              title="No lead"
              active={project.projectLead === undefined}
              onPress={() => act(() => updateProject({ id: project._id, projectLead: null }), "Couldn't set the lead")}
            />
            {(users ?? []).map((user) => (
              <SheetRow
                key={user._id}
                title={userLabel(user) ?? "Unknown"}
                active={project.projectLead === user._id}
                onPress={() => act(() => updateProject({ id: project._id, projectLead: user._id }), "Couldn't set the lead")}
              />
            ))}
          </>
        );
      case "copy":
        return (
          <>
            {projectCopyActions({ hasLink: repoOf(project) !== undefined, branchName: project.branchName }).map((action) =>
              copyRow(action, project),
            )}
          </>
        );
    }
  };

  const titles: Record<Page, string> = {
    root: target?.title ?? "",
    lead: labels.projectLead,
    copy: labels.copy,
  };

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
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      >
        <DialogContent onShow={() => renameInput.current?.focus()}>
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
          </DialogHeader>
          <Input
            ref={renameInput}
            accessibilityLabel="Project title"
            value={renameValue}
            onChangeText={setRenameValue}
            onSubmitEditing={() => void saveRename()}
            returnKeyType="done"
            selectTextOnFocus
          />
          <DialogFooter>
            <Button variant="ghost" disabled={isRenaming} onPress={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button disabled={renameValue.trim() === "" || isRenaming} onPress={() => void saveRename()}>
              {isRenaming ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
        title={archiveText.confirmTitle}
        description={
          <Text className="font-instrument-sans-semibold" style={{ fontWeight: "600", color: theme.foreground }}>
            {archiveTarget?.title}
          </Text>
        }
        confirmLabel={archiveText.label}
        onConfirm={() => {
          if (archiveTarget) archive(archiveTarget._id);
        }}
      />
    </>
  );

  return {
    openSheet: (project: ProjectMenuTarget) => {
      setPage("root");
      setTarget(project);
    },
    unarchive,
    dialogs,
  };
}
