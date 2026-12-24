import type { ProjectTaskFacts } from "@eva/shared/projectStatus";
import { v, type GenericValidator } from "convex/values";
import { taskStatusValidator } from "./enums";
import { prStateValidator } from "./tableFields";

/**
 * `ProjectTaskFacts` (`@eva/shared/projectStatus`) as a return value: what
 * clients pass to the shared rules (`projectStatus`, `projectTaskNeedsYou`).
 * `satisfies` makes a fact missing here a type error: Convex rejects the whole
 * query at runtime for a field its validator does not list.
 */
export const projectTaskFactsValidator = v.object({
  id: v.string(),
  numId: v.optional(v.number()),
  status: taskStatusValidator,
  prState: v.optional(prStateValidator),
  waitsOnPerson: v.optional(v.boolean()),
  approved: v.boolean(),
  withCoordinator: v.optional(v.boolean()),
  halted: v.optional(v.union(v.literal("failed"), v.literal("cancelled"))),
  usageLimited: v.boolean(),
  runPending: v.boolean(),
  turnOpen: v.boolean(),
  scheduled: v.optional(v.boolean()),
  coordinatorRetries: v.optional(v.number()),
  openAsk: v.optional(v.union(v.literal("coordinator"), v.literal("person"))),
  opus: v.boolean(),
} satisfies Record<keyof ProjectTaskFacts, GenericValidator>);

const needsYouValidator = v.union(
  v.literal("usage_limit"),
  v.literal("failed"),
  v.literal("stopped"),
  v.literal("pr_closed"),
  v.literal("review"),
  v.literal("question"),
);

/**
 * One project session row. A session in a repo the reader cannot open is `locked`: only
 * its id, so derived counts still include it.
 */
export const projectTaskRowValidator = v.union(
  v.object({ locked: v.literal(true), sessionId: v.id("sessions") }),
  v.object({
    locked: v.literal(false),
    sessionId: v.id("sessions"),
    numId: v.optional(v.number()),
    title: v.string(),
    path: v.optional(v.string()),
    workStatus: taskStatusValidator,
    stage: v.union(
      v.literal("launched"),
      v.literal("in_review"),
      v.literal("in_progress"),
      v.literal("todo"),
    ),
    withCoordinator: v.boolean(),
    phaseLabel: v.optional(v.string()),
    repoId: v.optional(v.id("githubRepos")),
    repo: v.optional(v.string()),
    prState: v.optional(prStateValidator),
    prUrl: v.optional(v.string()),
    needsYou: v.optional(needsYouValidator),
    waitingForCoordinator: v.boolean(),
    scheduledAt: v.optional(v.number()),
    openAsk: v.optional(v.string()),
    newReports: v.array(v.string()),
    latestReply: v.optional(v.string()),
    coordinatorRetries: v.number(),
  }),
);

