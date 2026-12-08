import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { Id } from "@eva/backend";
import { api } from "@eva/backend";
import {
  DONE_LABELS,
  isTitleRegenerating,
  sessionForkBlockedReason,
} from "@eva/shared";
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
  IconLink,
  IconFolder,
  IconFolderPlus,
  IconFolders,
  IconPencil,
  IconSparkles,
} from "@tabler/icons-react";
import { useAction, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { withMutationToast } from "@/lib/utils/mutationToast";
import { PrActionsSubmenus } from "@/lib/components/pr-menu/PrActionsSubmenus";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";

export interface SessionMenuSession {
  _id: Id<"sessions">;
  title: string;
  branchName?: string;
  prUrl?: string;
  titleRegeneration?: { startedAt: number };
  sandboxId?: string;
  isExecuting?: boolean;
}

/**
 * Whether a session's title is being regenerated right now. The flag alone is
 * not enough: a run that died before clearing it would pin the hint forever, so
 * it expires after a couple of minutes. Polled on a coarse clock so a sidebar
 * full of rows does not re-render every second.
 */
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
  onReopen?: () => Promise<void>;
  onRecapRequest?: () => void;
  onGroupIntoProject?: () => void;
}

/**
 * Session menu body shared by the sidebar session row, the Chrome-style
 * session tab and the chat header "…" menu. Callers decide which actions
 * apply by passing or omitting the handlers; the items themselves are
 * identical in every place.
 */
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
  onReopen,
  onRecapRequest,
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
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const branchName = hideGitDetails ? undefined : session.branchName;
  const prUrl = hideGitDetails ? undefined : session.prUrl;
  const prs = useOwnerPullRequests({ kind: "session", sessionId: session._id });
  const forkBlockedReason = sessionForkBlockedReason(session);

  const showOpenPr = prs.length === 0 && prUrl !== undefined;
  const showSendForReview = onSendForReview !== undefined && !hideGitDetails;
  const hasPrGroup = prs.length > 0 || showOpenPr || showSendForReview;

  return (
    <>
      {onRecapRequest ? (
        <>
          <Item onSelect={onRecapRequest}>
            <IconSparkles size={iconSize} />
            Recap chat
          </Item>
          <Separator />
        </>
      ) : null}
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
              void withMutationToast(
                regenerateTitle({ sessionId: session._id }),
                "Title updated",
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
      {onForkNavigate ? (
        <Item
          disabled={forkBlockedReason !== null}
          onSelect={() => {
            const toastId = "session-fork";
            toast.loading("Forking session…", { id: toastId });
            forkSession({ sessionId: session._id }).then(
              ({ numId }) => {
                toast.success("Session forked", { id: toastId });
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
          title={skipConfirmTitle("Send for Review")}
        >
          <IconEye size={iconSize} className="text-status-code-review" />
          Send for Review
          <ConfirmSkipHint />
        </Item>
      ) : null}
      {onGroupIntoProject ? (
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
                toast.success(`Added to ${project.title}`, { id: toastId });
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
