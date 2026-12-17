import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { Id } from "@eva/backend";
import type { ReactNode } from "react";
import {
  SandboxErrorNotice,
  useSessionSandboxError,
} from "@/lib/components/sandbox/SandboxErrorNotice";
import { BackgroundAgentsChip } from "./BackgroundAgentsChip";
import { GoalBanner } from "./GoalBanner";
import { PendingReviewCommentChips } from "./PendingReviewCommentChips";
import type { SandboxChatSurface } from "./sandboxChatSurface";
import { UsageLimitRecoveryBanner } from "./UsageLimitRecoveryBanner";
import { useStopBackgroundAgent } from "./useStopBackgroundAgent";
import { RoutedThreadsBanner } from "@/lib/components/routed/RoutedThreadsBanner";

/**
 * The banner stack every sandbox chat renders above its composer: the `/goal`
 * banner, the pending review-comment chips and the usage-limit recovery card, with slots for whatever else a
 * surface puts between or after them. Status chips are not here: they go to
 * `SandboxChatStatusChips`, which shares the skill suggestions' row.
 */
export function SandboxChatPreInput({
  surface,
  beforeBanner,
  afterBanner,
  onRetrySandbox,
}: {
  surface: SandboxChatSurface;
  beforeBanner?: ReactNode;
  afterBanner?: ReactNode;
  /** Wakes the sandbox again after a failed start; absent when the chat cannot. */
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
      {surface.entity && onRetrySandbox ? (
        <SandboxStartError
          sessionId={surface.entity.sessionId}
          onRetry={onRetrySandbox}
        />
      ) : null}
    </>
  );
}

/** The failed-wake notice, shown only while the owned session is in the error state. */
function SandboxStartError({
  sessionId,
  onRetry,
}: {
  sessionId: Id<"sessions">;
  onRetry: () => void;
}) {
  const sandboxError = useSessionSandboxError(sessionId);
  if (sandboxError === undefined) return null;
  return <SandboxErrorNotice sandboxError={sandboxError} onRetry={onRetry} />;
}

/**
 * The status chips every sandbox chat puts on the composer's chip row (next
 * to the skill suggestions): the background agents chip plus surface chips.
 * Each chip opens its own list, so background work never pushes the composer
 * down.
 */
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
