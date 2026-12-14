import type { Doc } from "../_generated/dataModel";

/**
 * A session's deployment status per push. Each push starts a poll chain with a
 * new generation and sets `queued`. Polls move it to building, deployed or
 * error; deployed and error are final for that chain. When the poll budget
 * runs out on queued or building, the status clears (nothing to show).
 */
export type SessionDeploymentStatus = NonNullable<
  Doc<"sessions">["deploymentStatus"]
>;

export type DeploymentPollEvent =
  | { kind: "poll"; status: SessionDeploymentStatus }
  | { kind: "gave_up" };

function isFinal(status: SessionDeploymentStatus | undefined): boolean {
  return status === "deployed" || status === "error";
}

/** The generation for a new push's poll chain. */
export function nextDeploymentPollGeneration(
  current: number | undefined,
): number {
  return (current ?? 0) + 1;
}

/**
 * Only the newest chain writes. A chain scheduled before generations existed
 * carries none and still writes until the next push starts a numbered chain.
 */
export function isCurrentDeploymentPoll(
  current: number | undefined,
  attempt: number | undefined,
): boolean {
  return current === attempt;
}

export function nextDeploymentStatus(
  from: SessionDeploymentStatus | undefined,
  event: DeploymentPollEvent,
): SessionDeploymentStatus | undefined {
  if (event.kind === "gave_up") return isFinal(from) ? from : undefined;
  if (isFinal(from) && !isFinal(event.status)) return from;
  return event.status;
}
