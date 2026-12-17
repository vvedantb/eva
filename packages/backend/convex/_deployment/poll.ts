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

export const deploymentPoll = v.union(
  v.object({
    phase: v.literal("polling"),
    generation: v.number(),
    attempt: v.number(),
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
      attempt: 0,
    },
    deploymentStatus: "queued" as const,
    deploymentUrl: undefined,
  };
}

export function isTerminalDeploymentStatus(status: Status) {
  return status === "deployed" || status === "error" || status === "timed_out";
}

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
      ? poll.phase !== "polling" ||
        poll.generation !== generation ||
        poll.attempt !== attempt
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
  const deploymentPoll: Poll = retry
    ? { phase: "polling", generation, attempt: attempt + 1 }
    : { phase: "settled", generation };
  return {
    deploymentPoll,
    deploymentStatus: last && !finished ? ("timed_out" as const) : status,
    deploymentUrl:
      last && !finished ? undefined : (observed?.url ?? current.deploymentUrl),
  };
}
