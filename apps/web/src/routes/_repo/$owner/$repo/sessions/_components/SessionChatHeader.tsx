import type { Doc } from "@eva/backend";
import { SandboxCommitPushButton } from "@/lib/components/sandbox/SandboxCommitPushButton";
import { SandboxStartStopButton } from "@/lib/components/sandbox/SandboxStartStopButton";
import { useSessionSandboxError } from "@/lib/components/sandbox/SandboxErrorNotice";
import { SessionHeaderMenu } from "./SessionHeaderMenu";
import { canSendSessionForReview } from "../_utils/sessionReadOnly";
import { PrMergeConfetti } from "@/lib/components/celebration/PrMergeConfetti";

interface SessionChatHeaderArgs {
  session: Doc<"sessions">;
  isExecuting: boolean;
  isSandboxActive: boolean;
  isSandboxToggling: boolean;
  sandboxGitSync: Doc<"sessions">["sandboxGitSync"];
  isAssistantResponding: boolean;
  onSandboxToggle: (action: "start" | "stop") => void;
  onOpenReviewModal: () => void;
}

export function useSessionChatHeader({
  session,
  isExecuting,
  isSandboxActive,
  isSandboxToggling,
  sandboxGitSync,
  isAssistantResponding,
  onSandboxToggle,
  onOpenReviewModal,
}: SessionChatHeaderArgs) {
  const sessionId = session._id;
  const canSendForReview =
    session.archive === undefined && canSendSessionForReview(session);
  const sandboxError = useSessionSandboxError(sessionId);

  const headerRight = (
    <>
      <PrMergeConfetti owner={{ kind: "session", sessionId }} />
      <SandboxCommitPushButton
        gitSync={sandboxGitSync}
        isSandboxActive={isSandboxActive}
        target={{ kind: "session", sessionId }}
      />
      <SandboxStartStopButton
        isActive={isSandboxActive}
        isToggling={isSandboxToggling}
        onToggle={onSandboxToggle}
        isAssistantResponding={isAssistantResponding}
        hasStartError={sandboxError !== undefined}
      />
      <SessionHeaderMenu
        session={session}
        isExecuting={isExecuting}
        onOpenReviewModal={canSendForReview ? onOpenReviewModal : undefined}
      />
    </>
  );

  return headerRight;
}
