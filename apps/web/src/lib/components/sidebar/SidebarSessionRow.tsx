import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import type { PrState } from "@eva/shared";
import { m } from "motion/react";
import { api, type Id } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  toast,
  useRequestConfirm,
} from "@vvedantb/ui";
import { useState } from "react";
import { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { SessionRenamePopover } from "@/lib/components/rename/SessionRenamePopover";
import { SidebarSessionItem } from "@/lib/components/sidebar/SidebarSessionItem";
import { useGroupIntoProjectDialog } from "@/lib/components/sidebar/GroupIntoProjectDialog";
import type { SandboxStatus } from "@/lib/components/sandbox/sandboxStatusStyles";
import {
  sessionHrefForRow,
  type RepoPathParts,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  SessionMenuItems,
} from "@/lib/components/sidebar/SessionMenuItems";
import { SharedLayoutNavSurface } from "@/lib/components/sidebar/SharedLayoutNav";
import {
  SessionReviewModal,
  useSendSessionForReview,
} from "@/routes/_repo/$owner/$repo/sessions/_components/SessionReviewModal";
import { canSendSessionForReview } from "@/routes/_repo/$owner/$repo/sessions/_utils/sessionReadOnly";
import { sidebarRowPresence } from "@/lib/components/sidebar/_utils/sidebarRowPresence";

interface SessionItem {
  _id: Id<"sessions">;
  repoId: Id<"githubRepos">;
  numId?: number;
  _creationTime: number;
  userId: Id<"users">;
  title: string;
  status: SandboxStatus;
  sandboxError?: string;
  isExecuting?: boolean;
  isAwaitingAnswer?: boolean;
  hasUnread?: boolean;
  updatedAt?: number;
  sandboxId?: string;
  branchName?: string;
  baseBranch?: string;
  prUrl?: string;
  prState?: PrState;
  linkedFrom?: RepoPathParts;
  linkedRepoCount?: number;
  forkedFromSessionId?: Id<"sessions">;
  workStatus?: string;
  scheduledAt?: number;
  computerId?: Id<"computers">;
  controlsComputer?: boolean;
}

interface SidebarSessionRowProps<T extends SessionItem> {
  session: T;
  isSelected: boolean;
  repo: RepoWithLogo;
  onNavigate?: () => void;
  onMarkDoneRequest: (session: T) => void;
  onDeleteRequest: (session: T) => void;
  onForkNavigate: (pathSegment: string) => void;
  showApp?: boolean;
}

export function SidebarSessionRow<T extends SessionItem>({
  session,
  isSelected,
  repo,
  onNavigate,
  onMarkDoneRequest,
  onDeleteRequest,
  onForkNavigate,
  showApp,
}: SidebarSessionRowProps<T>) {
  const href = sessionHrefForRow(repo, session);
  const canSendForReview = canSendSessionForReview(session);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();
  const { sendForReview } = useSendSessionForReview(session._id);
  const draftMarks = useQuery(api.drafts.listMarks, { repoId: session.repoId });
  const hasDraft = draftMarks?.sessionIds.includes(session._id) ?? false;
  const groupDialog = useGroupIntoProjectDialog(session);
  const rename = useRenamePopover();

  return (
    <>
      <ContextMenu>
        <SessionRenamePopover session={session} rename={rename}>
          <ContextMenuTrigger asChild>
            <m.div
              {...sidebarRowPresence}
            >
              <SharedLayoutNavSurface
                itemId={session._id}
                isActive={isSelected}
                className="group rounded-menu-item"
              >
                <SidebarSessionItem
                  href={href}
                  title={session.title}
                  sessionId={session._id}
                  userId={session.userId}
                  createdAt={session._creationTime}
                  updatedAt={session.updatedAt}
                  status={session.status}
                  sandboxError={session.sandboxError}
                  isExecuting={session.isExecuting === true}
                  isAwaitingAnswer={session.isAwaitingAnswer === true}
                  hasUnread={session.hasUnread === true}
                  hasDraft={hasDraft}
                  isSelected={isSelected}
                  onNavigate={onNavigate}
                  prUrl={session.prUrl}
                  prState={session.prState}
                  baseBranch={session.baseBranch}
                  linkedFrom={session.linkedFrom}
                  linkedRepoCount={session.linkedRepoCount}
                  forkedFromSessionId={session.forkedFromSessionId}
                  repo={repo}
                  showApp={showApp}
                  scheduledAt={session.scheduledAt}
                />
              </SharedLayoutNavSurface>
            </m.div>
          </ContextMenuTrigger>
        </SessionRenamePopover>
        <ContextMenuContent
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={rename.onMenuCloseAutoFocus}
        >
          <SessionMenuItems
            variant="context"
            showOpenInNewTab
            session={session}
            href={href}
            onRenameRequest={rename.request}
            onForkNavigate={onForkNavigate}
            onSendForReview={
              canSendForReview
                ? () =>
                    requestConfirm(
                      () => setIsReviewOpen(true),
                      () => {
                        void sendForReview().then((ok) => {
                          if (ok) toast.success("The PR is ready for review.");
                        });
                      },
                    )
                : undefined
            }
            onMarkDoneRequest={() => onMarkDoneRequest(session)}
            onDeleteRequest={
              session.workStatus === "todo"
                ? () => onDeleteRequest(session)
                : undefined
            }
            onGroupIntoProject={groupDialog.open}
          />
        </ContextMenuContent>
      </ContextMenu>
      {groupDialog.dialog}
      {canSendForReview ? (
        <SessionReviewModal
          sessionId={session._id}
          open={isReviewOpen}
          onClose={() => setIsReviewOpen(false)}
        />
      ) : null}
    </>
  );
}
