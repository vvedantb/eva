import type { Doc, Id } from "@eva/backend";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast, useRequestConfirm } from "@vvedantb/ui";
import { CHAT_HEADER_ACTIONS_CLASS } from "@/lib/components/ChatPageWrapper";
import { useHeaderActionsElement } from "@/lib/components/HeaderActionsSlot";
import type { SandboxChatState } from "@/lib/components/chat/SandboxChatPanel";
import { useSessionChatHeader } from "./SessionChatHeader";
import { PendingSessionMenu } from "./PendingSessionMenu";
import {
  SessionReviewModal,
  useSendSessionForReview,
} from "./SessionReviewModal";

export function SessionChatFrame({
  session,
  chatId,
  state,
  isSandboxActive,
  isSandboxToggling,
  onSandboxToggle,
  isPending,
  children,
}: {
  session: Doc<"sessions">;
  chatId: Id<"sessionChats">;
  state: SandboxChatState;
  isSandboxActive: boolean;
  isSandboxToggling: boolean;
  onSandboxToggle: (action: "start" | "stop") => void;
  isPending: boolean | undefined;
  children: ReactNode;
}) {
  const sessionId = session._id;
  const [showReviewModal, setShowReviewModal] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();
  const { sendForReview } = useSendSessionForReview(sessionId);
  const actionsElement = useHeaderActionsElement();
  const headerRight = useSessionChatHeader({
    session,
    chatId,
    isExecuting: state.isExecuting,
    messageCount: state.messages?.length ?? 0,
    isSandboxActive,
    isSandboxToggling,
    sandboxGitSync: session.sandboxGitSync,
    isAssistantResponding: state.isExecuting,
    onSandboxToggle,
    onOpenReviewModal: () =>
      requestConfirm(
        () => setShowReviewModal(true),
        () => {
          void sendForReview().then((ok) => {
            if (ok) toast.success("Sent to the team for review.");
          });
        },
      ),
  });

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {actionsElement
        ? createPortal(
            <div className={CHAT_HEADER_ACTIONS_CLASS}>
              {isPending ? (
                <PendingSessionMenu sessionId={sessionId} />
              ) : isPending === undefined ? null : (
                headerRight
              )}
            </div>,
            actionsElement,
          )
        : null}
      {children}
      <SessionReviewModal
        sessionId={sessionId}
        open={showReviewModal}
        onClose={() => setShowReviewModal(false)}
      />
    </div>
  );
}
