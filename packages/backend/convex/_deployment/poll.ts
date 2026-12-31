import { v, type Infer } from "convex/values";
import { deploymentStatusValidator } from "../_validators/enums";

export const MAX_POLL_ATTEMPTS = 20;
export const POLL_INTERVAL_MS = 30_000;

export const deploymentTarget = {
  sessionId: v.id("sessions"),
  installationId: v.number(),
  repoOwner: v.string(),
  repoName: v.string(),
  repoId: v.id("githubRepos"),
  branchName: v.string(),
  deploymentProjectName: v.optional(v.string()),
};

export const deploymentAttempt = {
  ...deploymentTarget,
  generation: v.optional(v.number()),
  attempt: v.number(),
};

/** `attempt` exists only on rows written before it moved to the job arguments. */
export const deploymentPoll = v.union(
  v.object({
    phase: v.literal("polling"),
    generation: v.number(),
    attempt: v.optional(v.number()),
  }),
  v.object({ phase: v.literal("settled"), generation: v.number() }),
);

export const pollObservation = v.union(
  v.object({ kind: v.literal("waiting") }),
  v.object({
    kind: v.literal("status"),
    status: deploymentStatusValidator,
    url: v.optional(v.string()),
    awaitingAlias: v.boolean(),
  }),
);

type Status = Infer<typeof deploymentStatusValidator>;
type Poll = Infer<typeof deploymentPoll>;

export function startDeploymentPoll(previous?: Poll) {
  return {
    deploymentPoll: {
      phase: "polling" as const,
      generation: (previous?.generation ?? 0) + 1,
    },
    deploymentStatus: "queued" as const,
    deploymentUrl: undefined,
  };
}

export function isTerminalDeploymentStatus(status: Status) {
  return status === "deployed" || status === "error" || status === "timed_out";
}

/**
 * The next state, or null when the job belongs to an older poll or this one
 * has settled. The generation is guard enough: Convex runs a scheduled action
 * at most once and each run schedules at most one successor, so a generation
 * never has two jobs. The caller must not store the attempt, because every
 * write to the session re-runs the queries that read it.
 */
export function advanceDeploymentPoll(
  current: {
    deploymentPoll?: Poll;
    deploymentStatus?: Status;
    deploymentUrl?: string;
  },
  { generation = 0, attempt }: { generation?: number; attempt: number },
  observation: Infer<typeof pollObservation>,
) {
  const poll = current.deploymentPoll;
  if (
    poll
      ? poll.phase !== "polling" || poll.generation !== generation
      : generation !== 0
  )
    return null;

  const last = attempt >= MAX_POLL_ATTEMPTS;
  const prior = current.deploymentStatus ?? "queued";
  const terminal = isTerminalDeploymentStatus(prior);
  const observed =
    observation.kind === "status" && (!terminal || observation.status === prior)
      ? observation
      : undefined;
  const status = observed?.status ?? prior;
  const finished = isTerminalDeploymentStatus(status);
  const retry =
    !last &&
    (!finished ||
      observed?.awaitingAlias === true ||
      (!observed && !current.deploymentUrl));
  return {
    deploymentPoll: {
      phase: retry ? ("polling" as const) : ("settled" as const),
      generation,
    },
    deploymentStatus: last && !finished ? ("timed_out" as const) : status,
    deploymentUrl:
      last && !finished ? undefined : (observed?.url ?? current.deploymentUrl),
  };
}
