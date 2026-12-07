import { useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { api, type Doc, type Id } from "@eva/backend";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  useRequestConfirm,
} from "@vvedantb/ui";
import { IconDots } from "@tabler/icons-react";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { sessionHrefForRow } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  SessionMenuItems,
  useIsRegeneratingTitle,
} from "@/lib/components/sidebar/SessionMenuItems";
import {
  SessionDialogs,
  type SessionArchiveTarget,
  type SessionRenameTarget,
} from "@/lib/components/sidebar/SessionDialogs";
import { useArchiveSession } from "@/lib/components/sidebar/useArchiveSession";
import { useRecapChat } from "@/lib/components/chat/useRecapChat";
import { useGroupIntoProjectDialog } from "@/lib/components/sidebar/GroupIntoProjectDialog";

interface SessionHeaderMenuProps {
  session: Doc<"sessions">;
  isExecuting: boolean;
  chatId: Id<"sessionChats">;
  canRecap: boolean;
  onOpenReviewModal?: () => void;
}

/**
 * The chat header "…" menu. Same items as the sidebar row's right-click menu
 * (`SessionMenuItems`), plus Recap chat, which needs the open chat.
 */
export function SessionHeaderMenu({
  session,
  isExecuting,
  chatId,
  canRecap,
  onOpenReviewModal,
}: SessionHeaderMenuProps) {
  const recapChat = useRecapChat(chatId);
  const { repo, basePath } = useRepo();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { request: requestConfirm } = useRequestConfirm();
  const { archive } = useArchiveSession();
  const unarchiveSession = useMutation(api.sessions.unarchive);
  const isRegeneratingTitle = useIsRegeneratingTitle(session);
  const [renameTarget, setRenameTarget] = useState<SessionRenameTarget | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [archiveTarget, setArchiveTarget] =
    useState<SessionArchiveTarget | null>(null);
  const isArchived = session.archive !== undefined;
  const pathSegment = entityPathSegment(session);
  const groupDialog = useGroupIntoProjectDialog(session);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="secondary" aria-label="More">
            <IconDots size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <SessionMenuItems
            variant="dropdown"
            session={{ ...session, isExecuting }}
            href={sessionHrefForRow(repo, session)}
            isRegeneratingTitle={isRegeneratingTitle}
            onRecapRequest={canRecap ? recapChat : undefined}
            onRenameRequest={
              isArchived
                ? undefined
                : () => {
                    setRenameTarget({ session });
                    setRenameValue(session.title);
                  }
            }
            onForkNavigate={(segment) => {
              void navigate({
                to: toInternalRepoHref(`${basePath}/sessions/${segment}`),
              });
            }}
            onSendForReview={onOpenReviewModal}
            onGroupIntoProject={isArchived ? undefined : groupDialog.open}
            onArchiveRequest={
              isArchived || pathSegment === null
                ? undefined
                : () => {
                    const target = { session, repo, pathSegment };
                    requestConfirm(
                      () => setArchiveTarget(target),
                      () => {
                        void archive(target, pathname);
                      },
                    );
                  }
            }
            onUnarchive={
              isArchived
                ? async () => {
                    try {
                      await unarchiveSession({ id: session._id });
                      mutationSuccess("Session restored", "session-unarchive");
                    } catch {
                      mutationError(
                        "Couldn't restore session",
                        "session-unarchive",
                      );
                    }
                  }
                : undefined
            }
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {groupDialog.dialog}
      <SessionDialogs
        pathname={pathname}
        renameTarget={renameTarget}
        renameValue={renameValue}
        onRenameValueChange={setRenameValue}
        onCloseRename={() => setRenameTarget(null)}
        archiveTarget={archiveTarget}
        onCloseArchive={() => setArchiveTarget(null)}
      />
    </>
  );
}
