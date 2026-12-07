import { api, type Id } from "@eva/backend";
import { sessionCountLabel, sessionForkBlockedReason, sessionMenuActions, type PrState, type SessionMenuAction } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconArchive,
  IconArchiveOff,
  IconClipboard,
  IconCloudUpload,
  IconEye,
  IconFolder,
  IconFolderPlus,
  IconGitBranch,
  IconGitFork,
  IconGitPullRequest,
  IconLink,
  IconLinkOff,
  IconPencil,
  IconSparkles,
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
import { useSimpleView } from "@/chat/ComposerFooter";
import { WEB_URL } from "@/config";
import { prRowLabel, useOpenPr, useOwnerPullRequests, usePullRequestsSheet } from "@/reviews/PullRequestsSheet";
import { useScheme } from "@/ui/theme";

/** The session a menu acts on: a Sessions row or the open chat's session. */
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
  inGroup?: boolean;
  sandboxId?: string;
  isExecuting?: boolean;
};

/** A linked-session group, for its header menu (Rename group, and Archive group in the active list). */
export type SessionGroupTarget = {
  sessionId: Id<"sessions">;
  name?: string;
  label: string;
  archivable?: boolean;
};

type RenameTarget = { kind: "session"; session: SessionActionTarget } | { kind: "group"; group: SessionGroupTarget };

/** The web `SessionMenuItems` label and icon of each action; Archive is its `text-warning` item. */
export const SESSION_ACTION_ITEMS: Record<
  SessionMenuAction,
  { label: string; icon: ComponentType<IconProps>; warning?: boolean }
> = {
  rename: { label: "Rename", icon: IconPencil },
  regenerateTitle: { label: "Regenerate title", icon: IconSparkles },
  fork: { label: "Fork session", icon: IconGitFork },
  copyTitle: { label: "Copy title", icon: IconClipboard },
  copyLink: { label: "Copy link", icon: IconLink },
  copyBranchName: { label: "Copy branch name", icon: IconGitBranch },
  openPr: { label: "Open PR", icon: IconGitPullRequest },
  sendForReview: { label: "Send for Review", icon: IconEye },
  commitPush: { label: "Commit & push", icon: IconCloudUpload },
  removeFromGroup: { label: "Remove from group", icon: IconLinkOff },
  addToProject: { label: "Add to project", icon: IconFolderPlus },
  unarchive: { label: "Unarchive", icon: IconArchiveOff },
  archive: { label: "Archive", icon: IconArchive, warning: true },
};

/**
 * The web session menu on the phone: `openSheet` shows the row menu as a
 * bottom sheet (a long press stands in for the web right-click), `run` starts
 * one action, `openGroupSheet` shows a linked group's header menu (Rename
 * group), and `dialogs` holds the sheets and the web Rename and Archive
 * dialogs, so render it once. Writes are the web mutations; Archive is
 * `mobile.archiveSession`, the web stop-then-archive in one call.
 */
export function useSessionActions({
  onArchived,
  sessionId,
}: {
  onArchived?: () => void;
  sessionId?: Id<"sessions">;
} = {}) {
  const updateSession = useMutation(api.sessions.update);
  const archiveSession = useMutation(api.chats.archive);
  const unarchiveSession = useMutation(api.sessions.unarchive);
  const removeFromGroup = useMutation(api.sessions.removeFromGroup);
  const renameGroup = useMutation(api.sessions.renameGroup);
  const regenerateTitle = useAction(api.textGen.regenerateSessionTitle);
  const forkSession = useAction(api.sandbox.forkSession);
  const convex = useConvex();
  const router = useRouter();
  const simpleView = useSimpleView();
  const scheme = useScheme();
  const [sheetTarget, setSheetTarget] = useState<SessionActionTarget | null>(null);
  const [groupSheetTarget, setGroupSheetTarget] = useState<SessionGroupTarget | null>(null);
  const [archiveGroupTarget, setArchiveGroupTarget] = useState<SessionGroupTarget | null>(null);
  const archiveGroupMembers = useMutation(api.sessions.archiveGroup);
  const groupToArchive = useQuery(api.sessions.listGroup, archiveGroupTarget ? { id: archiveGroupTarget.sessionId } : "skip");
  const activeInGroup = groupToArchive?.members.filter((member) => !member.archived).length;
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<SessionActionTarget | null>(null);
  const [reviewTarget, setReviewTarget] = useState<SessionActionTarget | null>(null);
  const [projectTarget, setProjectTarget] = useState<SessionActionTarget | null>(null);
  const addToProject = useMutation(api.sessions.addToProject);
  const projectRepoId = projectTarget?.repoId;
  const projectsForTarget = useQuery(api.projects.list, projectRepoId ? { repoId: projectRepoId } : "skip");
  const createSessionPr = useAction(api.github.createSessionPr);
  const commitAndPush = useAction(api.sandbox.commitAndPushSandbox);
  const prOwnerSessionId = sheetTarget?.sessionId ?? sessionId;
  const ownerPrs = useOwnerPullRequests(prOwnerSessionId ? { kind: "session", sessionId: prOwnerSessionId } : undefined);
  const prSheet = usePullRequestsSheet();
  const openPr = useOpenPr();
  const prsOf = (target: SessionActionTarget) => (target.sessionId === prOwnerSessionId ? ownerPrs : []);
  const renameInput = useRef<ComponentRef<typeof TextInput>>(null);

  const itemFor = (action: SessionMenuAction) => {
    if (action === "commitPush" && simpleView) return { ...SESSION_ACTION_ITEMS.commitPush, label: "Save to GitHub" };
    if (action === "openPr") return { ...SESSION_ACTION_ITEMS.openPr, label: prRowLabel(ownerPrs, SESSION_ACTION_ITEMS.openPr.label) };
    return SESSION_ACTION_ITEMS[action];
  };

  const actionsFor = (target: SessionActionTarget) =>
    sessionMenuActions({ ...target, prUrl: target.prUrl ?? prsOf(target)[0]?.prUrl, simpleView });

  const openGroupRename = (group: SessionGroupTarget) => {
    setRenameValue(group.name ?? "");
    setRenameTarget({ kind: "group", group });
  };

  const unarchive = (sessionId: Id<"sessions">) => {
    unarchiveSession({ id: sessionId }).then(
      () => toast.success("Session restored", { id: "session-unarchive" }),
      () => toast.error("Couldn't restore session", { id: "session-unarchive" }),
    );
  };

  const run = (action: SessionMenuAction, target: SessionActionTarget) => {
    switch (action) {
      case "rename":
        setRenameValue(target.title);
        setRenameTarget({ kind: "session", session: target });
        return;
      case "regenerateTitle":
        regenerateTitle({ sessionId: target.sessionId }).then(
          () => toast.success("Title updated", { id: "session-regenerate-title" }),
          () => toast.error("Couldn't regenerate title", { id: "session-regenerate-title" }),
        );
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
            toast.success("Session forked", { id: "session-fork" });
            if (forked) router.push({ pathname: "/chat/[target]", params: { target: forked._id } });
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
          () => toast.success(simpleView ? "Saved to GitHub" : "Pushed to GitHub", { id: "session-commit-push" }),
          () => toast.error("Couldn't push the branch", { id: "session-commit-push" }),
        );
        return;
      case "addToProject":
        setProjectTarget(target);
        return;
      case "removeFromGroup":
        removeFromGroup({ sessionId: target.sessionId }).then(
          () => toast.success("Removed from group", { id: "session-group-remove" }),
          () => toast.error("Couldn't remove from group", { id: "session-group-remove" }),
        );
        return;
      case "unarchive":
        unarchive(target.sessionId);
        return;
      case "archive":
        setArchiveTarget(target);
        return;
    }
  };

  const canSaveRename = renameTarget?.kind === "group" || renameValue.trim() !== "";

  const saveRename = async () => {
    if (!renameTarget || !canSaveRename || isRenaming) return;
    setIsRenaming(true);
    try {
      if (renameTarget.kind === "session") {
        await updateSession({ id: renameTarget.session.sessionId, title: renameValue.trim() });
        toast.success("Session renamed", { id: "session-rename" });
      } else {
        await renameGroup({ sessionId: renameTarget.group.sessionId, name: renameValue });
        toast.success("Group renamed", { id: "session-group-rename" });
      }
      setRenameTarget(null);
    } catch {
      if (renameTarget.kind === "session") toast.error("Couldn't rename session", { id: "session-rename" });
      else toast.error("Couldn't rename group", { id: "session-group-rename" });
    }
    setIsRenaming(false);
  };

  const archive = async (target: SessionActionTarget) => {
    try {
      await archiveSession({ sessionId: target.sessionId });
    } catch {
      toast.error("Couldn't archive session", { id: "session-archive" });
      return;
    }
    toast.success("Session archived", {
      id: "session-archive",
      description: "The sandbox was stopped and any open PR closed.",
      action: { label: "Undo", onPress: () => unarchive(target.sessionId) },
    });
    onArchived?.();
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
                      warning={item.warning}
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
          <SheetRow icon={IconFolder} title="No projects in this app" disabled />
        ) : (
          projectsForTarget.map((project) => (
            <SheetRow
              key={project._id}
              icon={IconFolder}
              title={project.title}
              onPress={() => {
                const target = projectTarget;
                setProjectTarget(null);
                if (!target) return;
                toast.loading("Adding to project…", { id: "session-add-to-project" });
                addToProject({ sessionId: target.sessionId, projectId: project._id }).then(
                  ({ taskId }) => {
                    toast.success(`Added to ${project.title}`, { id: "session-add-to-project" });
                    router.push({ pathname: "/chat/[target]", params: { target: taskId } });
                  },
                  () => toast.error("Couldn't add the session", { id: "session-add-to-project" }),
                );
              }}
            />
          ))
        )}
      </MenuSheet>
      <MenuSheet
        open={groupSheetTarget !== null}
        onOpenChange={(open) => {
          if (!open) setGroupSheetTarget(null);
        }}
        title={groupSheetTarget?.label ?? ""}
      >
        <SheetRow
          icon={IconPencil}
          title="Rename group"
          onPress={() => {
            setGroupSheetTarget(null);
            if (groupSheetTarget) openGroupRename(groupSheetTarget);
          }}
        />
        {groupSheetTarget?.archivable ? (
          <SheetRow
            icon={IconArchive}
            title="Archive group"
            danger
            onPress={() => {
              setGroupSheetTarget(null);
              setArchiveGroupTarget(groupSheetTarget);
            }}
          />
        ) : null}
      </MenuSheet>
      <ConfirmDialog
        open={archiveGroupTarget !== null}
        onOpenChange={(open) => {
          if (!open) setArchiveGroupTarget(null);
        }}
        title="Archive group"
        description={
          <>
            This will archive {activeInGroup === undefined ? "every session" : sessionCountLabel(activeInGroup)} in{" "}
            <Text className="font-instrument-sans-medium" style={{ fontWeight: "500", color: EVA_THEME[scheme].foreground }}>
              {archiveGroupTarget?.label}
            </Text>
            . Their sandboxes stop, and open or draft PRs close. You can unarchive each session later.
          </>
        }
        confirmLabel="Archive all"
        variant="destructive"
        confirmDisabled={activeInGroup === 0}
        onConfirm={() => {
          const target = archiveGroupTarget;
          if (!target) return;
          archiveGroupMembers({ sessionId: target.sessionId }).then(
            ({ archived }) => toast.success(`${sessionCountLabel(archived)} archived`, { id: "session-group-archive" }),
            () => toast.error("Couldn't archive group", { id: "session-group-archive" }),
          );
        }}
      />
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      >
        <DialogContent onShow={() => renameInput.current?.focus()}>
          <DialogHeader>
            <DialogTitle>{renameTarget?.kind === "group" ? "Rename group" : "Rename session"}</DialogTitle>
          </DialogHeader>
          <Input
            ref={renameInput}
            accessibilityLabel={renameTarget?.kind === "group" ? "Group name" : "Session title"}
            placeholder={renameTarget?.kind === "group" ? "Group name" : undefined}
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
        title="Send for Code Review"
        description="Marks your PR ready for review. The session stays open."
        confirmLabel="Confirm"
        onConfirm={() => {
          const target = reviewTarget;
          if (!target) return;
          createSessionPr({ sessionId: target.sessionId }).then(
            () => toast.success("Review sent", { id: "session-review" }),
            () => toast.error("Couldn't create pull request", { id: "session-review" }),
          );
        }}
      />
      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
        title="Archive Session"
        description={
          <>
            This will stop the sandbox and remove{" "}
            <Text
              className="font-instrument-sans-medium"
              style={{ fontWeight: "500", color: EVA_THEME[scheme].foreground }}
            >
              {archiveTarget?.title}
            </Text>{" "}
            from the active list. An open or draft PR will be closed, and reopened if you unarchive.
          </>
        }
        confirmLabel="Archive"
        variant="destructive"
        onConfirm={() => {
          if (archiveTarget) void archive(archiveTarget);
        }}
      />
    </>
  );

  return {
    openSheet: setSheetTarget,
    openGroupSheet: setGroupSheetTarget,
    actionsFor,
    itemFor,
    run,
    dialogs,
  };
}
