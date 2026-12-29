import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { Id } from "@eva/backend";
import type { ReactNode } from "react";
import {
  SandboxErrorNotice,
  useSessionSandboxError,
} from "@/lib/components/sandbox/SandboxErrorNotice";
import { StatusDot } from "@vvedantb/ui";
import { useChatComputer } from "@/lib/components/computers/useChatComputer";
import { BackgroundAgentsChip } from "./BackgroundAgentsChip";
import { GoalBanner } from "./GoalBanner";
import { PendingReviewCommentChips } from "./PendingReviewCommentChips";
import type { SandboxChatSurface } from "./sandboxChatSurface";
import { UsageLimitRecoveryBanner } from "./UsageLimitRecoveryBanner";
import { useStopBackgroundAgent } from "./useStopBackgroundAgent";
import { RoutedThreadsBanner } from "@/lib/components/routed/RoutedThreadsBanner";

export function SandboxChatPreInput({
  surface,
  beforeBanner,
  afterBanner,
  onRetrySandbox,
}: {
  surface: SandboxChatSurface;
  beforeBanner?: ReactNode;
  afterBanner?: ReactNode;
  onRetrySandbox?: () => void;
}) {
  return (
    <>
      <GoalBanner goal={surface.goal} sendCommand={surface.sendCommand} />
      {beforeBanner}
      <PendingReviewCommentChips />
      <UsageLimitRecoveryBanner surface={surface} />
      {afterBanner}
      {surface.entity ? <RoutedThreadsBanner entity={surface.entity} /> : null}
      {surface.entity && !surface.isReadOnly ? (
        <SandboxNotice
          sessionId={surface.entity.sessionId}
          onRetry={onRetrySandbox}
        />
      ) : null}
    </>
  );
}

function SandboxNotice({
  sessionId,
  onRetry,
}: {
  sessionId: Id<"sessions">;
  onRetry: (() => void) | undefined;
}) {
  const sandboxError = useSessionSandboxError(sessionId);
  const computer = useChatComputer(sessionId);
  if (computer?.waits) {
    return (
      <div
        role="status"
        className="flex min-w-0 items-center gap-2 rounded-surface bg-surface-secondary px-3 py-2 text-xs text-foreground"
      >
        <StatusDot tone={computer.tone} />
        {computer.waits}
      </div>
    );
  }
  if (sandboxError === undefined || !onRetry) return null;
  return <SandboxErrorNotice sandboxError={sandboxError} onRetry={onRetry} />;
}

export function SandboxChatStatusChips({
  surface,
  children,
}: {
  surface: SandboxChatSurface;
  children?: ReactNode;
}) {
  const { requestStop, stopDialog } = useStopBackgroundAgent(surface.entity);
  const hideBackgroundChips = useSimpleViewPart("backgroundChips");

  return (
    <>
      {hideBackgroundChips ? null : (
        <BackgroundAgentsChip
          backgroundAgents={surface.backgroundAgents}
          isReadOnly={surface.isReadOnly}
          onRequestStop={requestStop}
        />
      )}
      {children}
      {stopDialog}
    </>
  );
}
