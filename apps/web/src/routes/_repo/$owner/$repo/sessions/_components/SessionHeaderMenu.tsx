import { useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import type { Doc, Id } from "@eva/backend";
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
import { sessionHrefForRow } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  SessionMenuItems,
  useIsRegeneratingTitle,
} from "@/lib/components/sidebar/SessionMenuItems";
import {
  SessionDialogs,
  type SessionRenameTarget,
} from "@/lib/components/sidebar/SessionDialogs";
import type { SessionMarkDoneTarget } from "@/lib/components/sidebar/MarkDoneDialog";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";
import { useRecapChat } from "@/lib/components/chat/useRecapChat";
import { useGroupIntoProjectDialog } from "@/lib/components/sidebar/GroupIntoProjectDialog";
import { useSessionWorkMenu } from "./useSessionWorkMenu";

interface SessionHeaderMenuProps {
  session: Doc<"sessions">;
  isExecuting: boolean;
  chatId: Id<"sessionChats">;
  canRecap: boolean;
  onOpenReviewModal?: () => void;
}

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
  const { markDone, reopen } = useMarkSessionDone();
  const isRegeneratingTitle = useIsRegeneratingTitle(session);
  const [renameTarget, setRenameTarget] = useState<SessionRenameTarget | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [markDoneTarget, setMarkDoneTarget] =
    useState<SessionMarkDoneTarget | null>(null);
  const isArchived = session.archive !== undefined;
  const pathSegment = entityPathSegment(session);
  const groupDialog = useGroupIntoProjectDialog(session);
  const work = useSessionWorkMenu(session._id);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="secondary" aria-label="More">
            <IconDots size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {work.items}
          <SessionMenuItems
            variant="dropdown"
            session={{ ...session, isExecuting }}
            href={sessionHrefForRow(repo, session)}
            isRegeneratingTitle={isRegeneratingTitle}
            onRecapRequest={canRecap ? recapChat : undefined}
            onRenameRequest={() => {
              setRenameTarget({ session });
              setRenameValue(session.title);
            }}
            onForkNavigate={(segment) => {
              void navigate({
                to: toInternalRepoHref(`${basePath}/sessions/${segment}`),
              });
            }}
            onSendForReview={onOpenReviewModal}
            onGroupIntoProject={isArchived ? undefined : groupDialog.open}
            onMarkDoneRequest={
              isArchived || pathSegment === null
                ? undefined
                : () => {
                    const target = { session, repo, pathSegment };
                    requestConfirm(
                      () => setMarkDoneTarget(target),
                      () => {
                        void markDone(target, pathname);
                      },
                    );
                  }
            }
            onReopen={
              isArchived
                ? () => reopen(session._id)
                : undefined
            }
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {groupDialog.dialog}
      {work.dialog}
      <SessionDialogs
        pathname={pathname}
        renameTarget={renameTarget}
        renameValue={renameValue}
        onRenameValueChange={setRenameValue}
        onCloseRename={() => setRenameTarget(null)}
        markDoneTarget={markDoneTarget}
        onCloseMarkDone={() => setMarkDoneTarget(null)}
      />
    </>
  );
}
