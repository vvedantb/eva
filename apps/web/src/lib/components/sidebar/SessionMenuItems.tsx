import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { Id } from "@eva/backend";
import { api } from "@eva/backend";
import {
  archiveCopy,
  canJoinProject,
  DONE_LABELS,
  isTitleRegenerating,
  sessionForkBlockedReason,
} from "@eva/shared";
import { BOARD_COPY, type BoardWork } from "@eva/shared/boardAction";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  toast,
  ConfirmSkipHint,
  skipConfirmTitle,
  convexErrorMessage,
} from "@vvedantb/ui";
import {
  IconArrowBackUp,
  IconCheck,
  IconClipboard,
  IconCopy,
  IconExternalLink,
  IconEye,
  IconGitBranch,
  IconGitFork,
  IconLayoutKanban,
  IconLink,
  IconFolder,
  IconFolderPlus,
  IconFolders,
  IconPencil,
  IconSparkles,
  IconTrash,
} from "@vvedantb/ui/icons";
import { useAction, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { PrActionsSubmenus } from "@/lib/components/pr-menu/PrActionsSubmenus";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";
import { useBoardAction } from "@/lib/hooks/useBoardAction";

export interface SessionMenuSession extends BoardWork {
  _id: Id<"sessions">;
  title: string;
  branchName?: string;
  prUrl?: string;
  titleRegeneration?: { startedAt: number };
  sandboxId?: string;
  isExecuting?: boolean;
  controlsComputer?: boolean;
}

export function useIsRegeneratingTitle(session: SessionMenuSession): boolean {
  const now = useQuantizedNow(15_000);
  return isTitleRegenerating(session.titleRegeneration, now);
}

interface SessionMenuItemsProps {
  variant: "context" | "dropdown";
  session: SessionMenuSession;
  href: string;
  isRegeneratingTitle: boolean;
  showOpenInNewTab?: boolean;
  onRenameRequest?: () => void;
  onForkNavigate?: (pathSegment: string) => void;
  onSendForReview?: () => void;
  onMarkDoneRequest?: () => void;
  onDeleteRequest?: () => void;
  onReopen?: () => Promise<void>;
  onGroupIntoProject?: () => void;
}

export function SessionMenuItems({
  variant,
  session,
  href,
  isRegeneratingTitle,
  showOpenInNewTab = false,
  onRenameRequest,
  onForkNavigate,
  onSendForReview,
  onMarkDoneRequest,
  onDeleteRequest,
  onReopen,
  onGroupIntoProject,
}: SessionMenuItemsProps) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;
  const Separator =
    variant === "context" ? ContextMenuSeparator : DropdownMenuSeparator;
  const Sub = variant === "context" ? ContextMenuSub : DropdownMenuSub;
  const SubTrigger =
    variant === "context" ? ContextMenuSubTrigger : DropdownMenuSubTrigger;
  const SubContent =
    variant === "context" ? ContextMenuSubContent : DropdownMenuSubContent;
  const iconSize = variant === "context" ? 16 : 14;
  const regenerateTitle = useAction(api.textGen.regenerateSessionTitle);
  const forkSession = useAction(api.sandbox.forkSession);
  const simpleGitDetails = useSimpleViewPart("gitDetails");
  const hideGitDetails = simpleGitDetails || session.controlsComputer === true;
  const branchName = hideGitDetails ? undefined : session.branchName;
  const prUrl = hideGitDetails ? undefined : session.prUrl;
  const prs = useOwnerPullRequests({ kind: "session", sessionId: session._id });
  const { boardAction, run: runBoardAction } = useBoardAction(
    { kind: "session", id: session._id },
    session,
  );
  const forkBlockedReason = sessionForkBlockedReason(session);
  const showFork = onForkNavigate !== undefined && session.controlsComputer !== true;
  const showProject =
    onGroupIntoProject !== undefined &&
    canJoinProject({ archived: false, computerId: session.computerId });

  const showOpenPr = prs.length === 0 && prUrl !== undefined;
  const showSendForReview = onSendForReview !== undefined && !hideGitDetails;
  const hasPrGroup = prs.length > 0 || showOpenPr || showSendForReview;

  return (
    <>
      {showOpenInNewTab ? (
        <Item
          onSelect={() => {
            window.open(href, "_blank", "noopener,noreferrer");
          }}
        >
          <IconExternalLink size={iconSize} />
          Open in new tab
        </Item>
      ) : null}
      {onRenameRequest ? (
        <>
          <Item onSelect={onRenameRequest}>
            <IconPencil size={iconSize} />
            Rename
          </Item>
          <Item
            disabled={isRegeneratingTitle}
            onSelect={() => {
              void catchMutationError(
                regenerateTitle({ sessionId: session._id }),
                "Couldn't regenerate title",
                "session-regenerate-title",
              );
            }}
          >
            <IconSparkles size={iconSize} />
            Regenerate title
          </Item>
        </>
      ) : null}
      {showFork ? (
        <Item
          disabled={forkBlockedReason !== null}
          onSelect={() => {
            const toastId = "session-fork";
            toast.loading("Forking session…", { id: toastId });
            forkSession({ sessionId: session._id }).then(
              ({ numId }) => {
                toast.dismiss(toastId);
                onForkNavigate(String(numId));
              },
              (error) => {
                toast.error(
                  convexErrorMessage(error, "Couldn't fork session"),
                  { id: toastId },
                );
              },
            );
          }}
        >
          <IconGitFork size={iconSize} />
          Fork session
          {forkBlockedReason === null ? null : (
            <span className="ml-auto shrink-0 text-xs text-muted-foreground">
              {forkBlockedReason}
            </span>
          )}
        </Item>
      ) : null}
      <Sub>
        <SubTrigger>
          <IconCopy size={iconSize} />
          Copy
        </SubTrigger>
        <SubContent>
          <Item
            onSelect={() => {
              void navigator.clipboard.writeText(session.title);
            }}
          >
            <IconClipboard size={iconSize} />
            Title
          </Item>
          <Item
            onSelect={() => {
              void navigator.clipboard.writeText(window.location.origin + href);
            }}
          >
            <IconLink size={iconSize} />
            Link
          </Item>
          {branchName ? (
            <Item
              onSelect={() => {
                void navigator.clipboard.writeText(branchName).then(() => {
                  toast.success("Branch name copied");
                });
              }}
            >
              <IconGitBranch size={iconSize} />
              Branch name
            </Item>
          ) : null}
        </SubContent>
      </Sub>
      {hasPrGroup ? <Separator /> : null}
      <PrActionsSubmenus variant={variant} prs={prs} />
      {showOpenPr ? (
        <Item
          onSelect={() => {
            window.open(prUrl, "_blank", "noopener,noreferrer");
          }}
        >
          <IconExternalLink size={iconSize} />
          Open PR
        </Item>
      ) : null}
      {showSendForReview ? (
        <Item
          onSelect={onSendForReview}
          title={skipConfirmTitle("Mark PR ready")}
        >
          <IconEye size={iconSize} className="text-status-code-review" />
          Mark PR ready
          <ConfirmSkipHint />
        </Item>
      ) : null}
      {showProject ? (
        <>
          <Separator />
          <Sub>
            <SubTrigger>
              <IconFolderPlus size={iconSize} />
              Add to project
            </SubTrigger>
            <SubContent>
              <AddToProjectItems
                Item={Item}
                iconSize={iconSize}
                sessionId={session._id}
              />
            </SubContent>
          </Sub>
          <Item onSelect={onGroupIntoProject}>
            <IconFolders size={iconSize} />
            Group into project
          </Item>
        </>
      ) : null}
      {boardAction !== null ? (
        <>
          {showProject ? null : <Separator />}
          <Item onSelect={() => void runBoardAction(boardAction)}>
            <IconLayoutKanban size={iconSize} />
            {BOARD_COPY[boardAction].label}
          </Item>
        </>
      ) : null}
      {onReopen ? (
        <>
          <Separator />
          <Item
            onSelect={() => {
              void onReopen();
            }}
          >
            <IconArrowBackUp size={iconSize} />
            {DONE_LABELS.reopen}
          </Item>
        </>
      ) : null}
      {onMarkDoneRequest ? (
        <>
          <Separator />
          <Item
            onSelect={onMarkDoneRequest}
            title={skipConfirmTitle(DONE_LABELS.markDone)}
          >
            <IconCheck size={iconSize} />
            {DONE_LABELS.markDone}
            <ConfirmSkipHint />
          </Item>
        </>
      ) : null}
      {onDeleteRequest ? (
        <Item onSelect={onDeleteRequest}>
          <IconTrash size={iconSize} />
          {archiveCopy("task").label}
        </Item>
      ) : null}
    </>
  );
}

function AddToProjectItems({
  Item,
  iconSize,
  sessionId,
}: {
  Item: typeof ContextMenuItem | typeof DropdownMenuItem;
  iconSize: number;
  sessionId: Id<"sessions">;
}) {
  const projects = useQuery(api.sessions.moveTargets, { sessionId })?.projects;
  const addToProject = useMutation(api.sessions.addToProject);
  const navigate = useNavigate();
  if (projects === undefined) {
    return <Item disabled>Loading projects…</Item>;
  }
  if (projects.length === 0) {
    return <Item disabled>No projects</Item>;
  }
  return (
    <>
      {projects.map((project) => (
        <Item
          key={project._id}
          onSelect={() => {
            const toastId = "session-add-to-project";
            toast.loading("Adding to project…", { id: toastId });
            addToProject({ sessionId, projectId: project._id }).then(
              ({ href }) => {
                toast.dismiss(toastId);
                if (href && isInternalAppHref(href)) {
                  void navigate(hrefToNavigateOptions(href));
                }
              },
              (error) => {
                toast.error(
                  convexErrorMessage(error, "Couldn't add the session"),
                  { id: toastId },
                );
              },
            );
          }}
        >
          <IconFolder size={iconSize} />
          {project.title}
          {project.sameRepo ? null : (
            <span className="ml-auto pl-3 text-xs text-muted-foreground">
              {project.repoLabel}
            </span>
          )}
        </Item>
      ))}
    </>
  );
}
