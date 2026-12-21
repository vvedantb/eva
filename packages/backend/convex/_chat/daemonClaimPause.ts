export const DAEMON_CLAIM_PAUSE_MS = 60_000;

export type DaemonTurnSnapshot = {
  pendingTurnStaged: boolean;
  activeWorkflow: string | undefined;
  syntheticTurnMessageId: string | undefined;
};

function isMidTurn(snapshot: DaemonTurnSnapshot): boolean {
  return (
    snapshot.activeWorkflow !== undefined ||
    snapshot.syntheticTurnMessageId !== undefined
  );
}

export function isDaemonClaimPaused(input: {
  claimPausedUntil: number | undefined;
  now: number;
}): boolean {
  return (
    input.claimPausedUntil !== undefined && input.now < input.claimPausedUntil
  );
}

export function shouldDeferDaemonRespawn(snapshot: DaemonTurnSnapshot): boolean {
  return isMidTurn(snapshot) && !snapshot.pendingTurnStaged;
}
