import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api, type Id } from "@eva/backend";
import {
  archiveCopy,
  DONE_LABELS,
  sessionDoneCopy,
  sessionForkBlockedReason,
  sessionMenuActions,
  type PrState,
  type SessionMenuAction,
  readableServerError,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  BOARD_COPY,
  type BoardAction,
  type BoardWork,
} from "@eva/shared/boardAction";
import {
  IconArrowBackUp,
  IconCheck,
  IconClipboard,
  IconCloudUpload,
  IconEye,
  IconFolder,
  IconFolderPlus,
  IconFolders,
  IconGitBranch,
  IconGitFork,
  IconGitPullRequest,
  IconLayoutKanban,
  IconLink,
  IconPencil,
  IconSparkles,
  IconTrash,
  type IconProps,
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
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { Fragment, useRef, useState, type ComponentType, type ComponentRef } from "react";
import { Text, type TextInput } from "react-native";
import { WEB_URL } from "@/config";
import { prRowLabel, useOpenPr, useOwnerPullRequests, usePullRequestsSheet } from "@/reviews/PullRequestsSheet";
import { useBoardAction } from "@/work/useBoardAction";
import { useScheme } from "@/ui/theme";

export type SessionActionTarget = {
  sessionId: Id<"sessions">;
  title: string;
  archived: boolean;
  webPath: string;
  branchName?: string;
  prUrl?: string;
  prState?: PrState;
  repoId?: Id<"githubRepos">;
  hasUnpushedWork?: boolean;
  sandboxId?: string;
  isExecuting?: boolean;
  board?: BoardWork;
};

export const SESSION_ACTION_ITEMS: Record<
  SessionMenuAction,
  { label: string; icon: ComponentType<IconProps> }
> = {
  rename: { label: "Rename", icon: IconPencil },
  regenerateTitle: { label: "Regenerate title", icon: IconSparkles },
  fork: { label: "Fork session", icon: IconGitFork },
  copyTitle: { label: "Copy title", icon: IconClipboard },
  copyLink: { label: "Copy link", icon: IconLink },
  copyBranchName: { label: "Copy branch name", icon: IconGitBranch },
  openPr: { label: "Open PR", icon: IconGitPullRequest },
  sendForReview: { label: "Mark PR ready", icon: IconEye },
  commitPush: { label: "Commit & push", icon: IconCloudUpload },
  addToProject: { label: "Add to project", icon: IconFolderPlus },
  groupIntoProject: { label: "Group into project", icon: IconFolders },
  addToBoard: { label: BOARD_COPY.add.label, icon: IconLayoutKanban },
  removeFromBoard: { label: BOARD_COPY.remove.label, icon: IconLayoutKanban },
  reopen: { label: DONE_LABELS.reopen, icon: IconArrowBackUp },
  markDone: { label: DONE_LABELS.markDone, icon: IconCheck },
  delete: { label: archiveCopy("task").label, icon: IconTrash },
};

export function useSessionActions({
  onMarkedDone,
  sessionId,
}: {
  onMarkedDone?: () => void;
  sessionId?: Id<"sessions">;
} = {}) {
  const updateSession = useMutation(api.sessions.update);
  const markSessionDone = useMutation(api.sessions.markDone);
  const reopenSession = useMutation(api.sessions.reopen);
  const deleteSession = useMutation(api.sessions.deleteWork);
  const restoreSession = useMutation(api.sessions.restoreWork);
  const { boardActionOf, runBoardAction } = useBoardAction();
  const regenerateTitle = useAction(api.textGen.regenerateSessionTitle);
  const forkSession = useAction(api.sandbox.forkSession);
  const convex = useConvex();
  const router = useRouter();
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const scheme = useScheme();
  const [sheetTarget, setSheetTarget] = useState<SessionActionTarget | null>(null);
  const [renameTarget, setRenameTarget] = useState<SessionActionTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [markDoneTarget, setMarkDoneTarget] = useState<SessionActionTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SessionActionTarget | null>(null);
  const [reviewTarget, setReviewTarget] = useState<SessionActionTarget | null>(null);
  const [projectTarget, setProjectTarget] = useState<SessionActionTarget | null>(null);
  const addToProject = useMutation(api.sessions.addToProject);
  const [groupTarget, setGroupTarget] = useState<SessionActionTarget | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<Id<"sessions">>>(new Set());
  const groupIntoProject = useMutation(api.sessions.groupIntoProject);
  const moveTargetId = projectTarget?.sessionId ?? groupTarget?.sessionId;
  const moveTargets = useQuery(api.sessions.moveTargets, moveTargetId ? { sessionId: moveTargetId } : "skip");
  const projectsForTarget = moveTargets?.projects;
  const createSessionPr = useAction(api.github.createSessionPr);
  const commitAndPush = useAction(api.sandbox.commitAndPushSandbox);
  const prOwnerSessionId = sheetTarget?.sessionId ?? sessionId;
  const ownerPrs = useOwnerPullRequests(prOwnerSessionId ? { kind: "session", sessionId: prOwnerSessionId } : undefined);
  const prSheet = usePullRequestsSheet();
  const openPr = useOpenPr();
  const prsOf = (target: SessionActionTarget) => (target.sessionId === prOwnerSessionId ? ownerPrs : []);
  const renameInput = useRef<ComponentRef<typeof TextInput>>(null);

  const itemFor = (action: SessionMenuAction) => {
    if (action === "commitPush" && hideGitDetails) return { ...SESSION_ACTION_ITEMS.commitPush, label: "Save to GitHub" };
    if (action === "openPr") return { ...SESSION_ACTION_ITEMS.openPr, label: prRowLabel(ownerPrs, SESSION_ACTION_ITEMS.openPr.label) };
    return SESSION_ACTION_ITEMS[action];
  };

  const boardActionFor = (target: SessionActionTarget): BoardAction | null =>
    target.board ? boardActionOf(target.board) : null;

  const actionsFor = (target: SessionActionTarget) =>
    sessionMenuActions({ ...target, workStatus: target.board?.workStatus, boardAction: boardActionFor(target), prUrl: target.prUrl ?? prsOf(target)[0]?.prUrl, hideGit: hideGitDetails });

  const reopen = (sessionId: Id<"sessions">) => {
    const copy = sessionDoneCopy(false);
    reopenSession({ id: sessionId }).catch(() => toast.error(copy.failure, { id: "session-reopen" }));
  };

  const run = (action: SessionMenuAction, target: SessionActionTarget) => {
    switch (action) {
      case "rename":
        setRenameValue(target.title);
        setRenameTarget(target);
        return;
      case "regenerateTitle":
        regenerateTitle({ sessionId: target.sessionId }).catch(() => toast.error("Couldn't regenerate title", { id: "session-regenerate-title" }));
        return;
      case "fork": {
        const blocked = sessionForkBlockedReason(target);
        if (blocked !== null) {
          toast(`Can't fork: ${blocked}`, { id: "session-fork" });
          return;
        }
        toast.loading("Forking session…", { id: "session-fork" });
        forkSession({ sessionId: target.sessionId })
          .then(async ({ numId }) => {
            const forked = target.repoId ? await convex.query(api.sessions.getByNumId, { repoId: target.repoId, numId }) : null;
            if (!forked) {
              toast.success("Session forked", { id: "session-fork" });
              return;
            }
            toast.dismiss("session-fork");
            router.push({ pathname: "/chat/[target]", params: { target: forked._id } });
          })
          .catch((error: Error) => toast.error(error.message || "Couldn't fork session", { id: "session-fork" }));
        return;
      }
      case "copyTitle":
        void Clipboard.setStringAsync(target.title);
        return;
      case "copyLink":
        void Clipboard.setStringAsync(`${WEB_URL}${target.webPath}`);
        return;
      case "copyBranchName":
        if (target.branchName) {
          void Clipboard.setStringAsync(target.branchName).then(() => toast.success("Branch name copied"));
        }
        return;
      case "openPr": {
        const prs = prsOf(target);
        if (prs.length > 1) {
          prSheet.openFor({ kind: "session", sessionId: target.sessionId });
          return;
        }
        const prUrl = target.prUrl ?? prs[0]?.prUrl;
        if (prUrl) openPr(prUrl, target.repoId ?? prs[0]?.repoId);
        return;
      }
      case "sendForReview":
        setReviewTarget(target);
        return;
      case "commitPush":
        commitAndPush({ target: { kind: "session", sessionId: target.sessionId } }).then(
          () => toast.success(hideGitDetails ? "Saved to GitHub" : "Pushed to GitHub", { id: "session-commit-push" }),
          () => toast.error("Couldn't push the branch", { id: "session-commit-push" }),
        );
        return;
      case "addToProject":
        setProjectTarget(target);
        return;
      case "groupIntoProject":
        setPicked(new Set());
        setGroupTarget(target);
        return;
      case "addToBoard":
        void runBoardAction("add", { kind: "session", id: target.sessionId });
        return;
      case "removeFromBoard":
        void runBoardAction("remove", { kind: "session", id: target.sessionId });
        return;
      case "reopen":
        reopen(target.sessionId);
        return;
      case "markDone":
        setMarkDoneTarget(target);
        return;
      case "delete":
        setDeleteTarget(target);
        return;
    }
  };

  const canSaveRename = renameValue.trim() !== "";

  const saveRename = async () => {
    if (!renameTarget || !canSaveRename || isRenaming) return;
    setIsRenaming(true);
    try {
      await updateSession({ id: renameTarget.sessionId, title: renameValue.trim() });
      setRenameTarget(null);
    } catch {
      toast.error("Couldn't rename session", { id: "session-rename" });
    }
    setIsRenaming(false);
  };

  const markDone = async (sessionId: Id<"sessions">) => {
    const copy = sessionDoneCopy(true);
    try {
      await markSessionDone({ id: sessionId });
    } catch {
      toast.error(copy.failure, { id: "session-mark-done" });
      return;
    }
    toast.success(copy.success, {
      id: "session-mark-done",
      action: { label: "Undo", onPress: () => reopen(sessionId) },
    });
    onMarkedDone?.();
  };

  const deleteTodo = async (sessionId: Id<"sessions">) => {
    const copy = archiveCopy("task");
    try {
      await deleteSession({ id: sessionId });
    } catch {
      toast.error(copy.archiveFailed, { id: "task-archive" });
      return;
    }
    toast.success(copy.archived, {
      id: "task-archive",
      action: {
        label: "Undo",
        onPress: () => {
          restoreSession({ id: sessionId }).catch(() => toast.error(copy.unarchiveFailed, { id: "task-unarchive" }));
        },
      },
    });
  };

  const dialogs = (
    <>
      {prSheet.sheet}
      <MenuSheet
        open={sheetTarget !== null}
        onOpenChange={(open) => {
          if (!open) setSheetTarget(null);
        }}
        title={sheetTarget?.title ?? ""}
      >
        {sheetTarget
          ? actionsFor(sheetTarget).map((group, index) => (
              <Fragment key={group.join()}>
                {index > 0 ? <MenuDivider /> : null}
                {group.map((action) => {
                  const item = itemFor(action);
                  return (
                    <SheetRow
                      key={action}
                      icon={item.icon}
                      title={item.label}
                      onPress={() => {
                        setSheetTarget(null);
                        run(action, sheetTarget);
                      }}
                    />
                  );
                })}
              </Fragment>
            ))
          : null}
      </MenuSheet>
      <MenuSheet
        open={projectTarget !== null}
        onOpenChange={(open) => {
          if (!open) setProjectTarget(null);
        }}
        title="Add to project"
      >
        {projectsForTarget === undefined ? (
          <SheetRow icon={IconFolder} title="Loading projects…" disabled />
        ) : projectsForTarget.length === 0 ? (
          <SheetRow icon={IconFolder} title="No projects" disabled />
        ) : (
          projectsForTarget.map((project) => (
            <SheetRow
              key={project._id}
              icon={IconFolder}
              title={project.title}
              detail={project.sameRepo ? undefined : project.repoLabel}
              onPress={() => {
                const target = projectTarget;
                setProjectTarget(null);
                if (!target) return;
                toast.loading("Adding to project…", { id: "session-add-to-project" });
                addToProject({ sessionId: target.sessionId, projectId: project._id }).then(
                  (added) => {
                    toast.dismiss("session-add-to-project");
                    router.push({ pathname: "/chat/[target]", params: { target: added.sessionId } });
                  },
                  () => toast.error("Couldn't add the session", { id: "session-add-to-project" }),
                );
              }}
            />
          ))
        )}
      </MenuSheet>
      <MenuSheet
        open={groupTarget !== null}
        onOpenChange={(open) => {
          if (!open) setGroupTarget(null);
        }}
        title="Group into project"
      >
        {groupTarget ? <SheetRow title={groupTarget.title} active multiple disabled /> : null}
        {moveTargets === undefined ? (
          <SheetRow title="Loading sessions…" disabled />
        ) : moveTargets.sessions.length === 0 ? (
          <SheetRow title="No other sessions" disabled />
        ) : (
          moveTargets.sessions.map((other) => (
            <SheetRow
              key={other._id}
              title={other.title}
              detail={other.repoLabel}
              active={picked.has(other._id)}
              multiple
              onPress={() => setPicked(toggled(picked, other._id))}
            />
          ))
        )}
        <MenuDivider />
        <SheetRow
          icon={IconFolders}
          title="Create project"
          disabled={picked.size === 0}
          onPress={() => {
            const target = groupTarget;
            setGroupTarget(null);
            if (!target) return;
            toast.loading("Creating project…", { id: "session-group-into-project" });
            groupIntoProject({ sessionIds: [target.sessionId, ...picked] }).then(
              ({ projectId }) => {
                toast.dismiss("session-group-into-project");
                router.push({ pathname: "/project/[projectId]", params: { projectId } });
              },
              () => toast.error("Couldn't create the project", { id: "session-group-into-project" }),
            );
          }}
        />
      </MenuSheet>
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isRenaming) setRenameTarget(null);
        }}
      >
        <DialogContent onShow={() => renameInput.current?.focus()}>
          <DialogHeader>
            <DialogTitle>Rename session</DialogTitle>
          </DialogHeader>
          <Input
            ref={renameInput}
            accessibilityLabel="Session title"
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
            <Button disabled={!canSaveRename || isRenaming} onPress={() => void saveRename()}>
              {isRenaming ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={reviewTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null);
        }}
        title="Mark PR ready"
        description="Takes the PR out of draft on GitHub."
        confirmLabel="Confirm"
        onConfirm={() => {
          const target = reviewTarget;
          if (!target) return;
          createSessionPr({ sessionId: target.sessionId }).then(
            () => toast.success("The PR is ready for review.", { id: "session-review" }),
            (error: Error) => toast.error(readableServerError(error, "Couldn't create pull request"), { id: "session-review" }),
          );
        }}
      />
      <ConfirmDialog
        open={markDoneTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMarkDoneTarget(null);
        }}
        title={DONE_LABELS.markDone}
        description={
          <>
            This stops the sandbox for{" "}
            <Text
              className="font-instrument-sans-medium"
              style={{ fontWeight: "500", color: EVA_THEME[scheme].foreground }}
            >
              {markDoneTarget?.title}
            </Text>
            . Open pull requests stay open. A new message reopens it.
          </>
        }
        confirmLabel={DONE_LABELS.markDone}
        onConfirm={() => {
          if (markDoneTarget) void markDone(markDoneTarget.sessionId);
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={archiveCopy("task").confirmTitle}
        description={deleteTarget?.title}
        confirmLabel={archiveCopy("task").label}
        onConfirm={() => {
          if (deleteTarget) void deleteTodo(deleteTarget.sessionId);
        }}
      />
    </>
  );

  return {
    openSheet: setSheetTarget,
    actionsFor,
    itemFor,
    run,
    markDone,
    dialogs,
  };
}

function toggled<T>(set: ReadonlySet<T>, item: T): ReadonlySet<T> {
  const next = new Set(set);
  if (next.has(item)) next.delete(item);
  else next.add(item);
  return next;
}
