import { v } from "convex/values";
import { EVA_REACTOR } from "@eva/shared/messageReactions";
import { deploymentPoll } from "../_deployment/poll";
import {
  aiModelValidator,
  aiProviderValidator,
  modelTraitsExecutionFields,
  reasoningLevelValidator,
} from "./aiModels";
import {
  backgroundProcessStatusValidator,
  deploymentStatusValidator,
  docKindValidator,
  chatLogEntryKindValidator,
  chatLogAuthorValidator,
  feedbackAuthorValidator,
  feedbackSentimentValidator,
  messageReactionKeyValidator,
  docVersionSourceValidator,
  errorTypeValidator,
  evaluationStatusValidator,
  evalFixStatusValidator,
  notificationTypeValidator,
  notificationUrgencyValidator,
  notificationPrefsValidator,
  evaluationKindValidator,
  evaluationTriggerValidator,
  prRecapOriginValidator,
  prRecapStatusValidator,
  priorityValidator,
  roleUserValidator,
  roleValidator,
  routedAuthorKindValidator,
  routedThreadStatusValidator,
  runModeValidator,
  runStatusValidator,
  sessionStatusValidator,
  interactionModeValidator,
  snapshotBuildKindValidator,
  snapshotBuildStatusValidator,
  snapshotBuildTriggerValidator,
  snapshotScheduleValidator,
  taskActivityFieldValidator,
  taskOriginValidator,
  taskStatusValidator,
  teamMemberRoleValidator,
  themeValidator,
  usageLimitCompletenessValidator,
  usageLimitProviderValidator,
  usageLimitStatusValidator,
  chatEntityKindValidator,
} from "./enums";
import {
  automationFindingValidator,
  customThemeValidator,
  envVarEntryValidator,
  evalIssueValidator,
  arenaScenarioResultValidator,
  experimentalFlagsValidator,
  repoShaValidator,
  sandboxGitSyncValidator,
  terminalPaneValidator,
  previewPanePathValidator,
  usageLimitWindowValidator,
  userFlowValidator,
  variationValidator,
} from "./shapes";
import { shortcutOverridesValidator } from "./shortcuts";
import { recapWalkthroughStepValidator } from "../_prRecapWorkflow/walkthrough";

const avePageContextArgFields = {
  path: v.string(),
  title: v.string(),
  timeZone: v.string(),
  selection: v.optional(v.string()),
};
export const avePageContextArgValidator = v.object(avePageContextArgFields);

export const avePageEntityValidator = v.object({
  kind: v.union(
    v.literal("session"),
    v.literal("quick task"),
    v.literal("project"),
    v.literal("doc"),
  ),
  title: v.string(),
  status: v.optional(v.string()),
});

export const avePageContextValidator = v.object({
  ...avePageContextArgFields,
  entity: v.optional(avePageEntityValidator),
});

/** A person's own computer, or "any": Eva then takes the one with the least load. */
export const computerChoiceValidator = v.union(v.id("computers"), v.literal("any"));

export const userFields = {
  clerkId: v.optional(v.string()),
  email: v.optional(v.string()),
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  fullName: v.optional(v.string()),
  isAdmin: v.optional(v.boolean()),
  role: v.optional(roleUserValidator),
  theme: v.optional(themeValidator),
  customTheme: v.optional(customThemeValidator),
  toolbarVisible: v.optional(v.boolean()),
  customInstructions: v.optional(v.string()),
  lastSeenAt: v.optional(v.number()),
  lastSeenPath: v.optional(v.string()),
  lastChangelogDismissedAt: v.optional(v.number()),
  onboardingCompletedAt: v.optional(v.number()),
  notificationPrefs: v.optional(notificationPrefsValidator),
  experimentalFlags: v.optional(experimentalFlagsValidator),
  shortcutOverrides: v.optional(shortcutOverridesValidator),
  grokBotWebhookUrl: v.optional(v.string()),
  grokBotWebhookKey: v.optional(v.string()),
  timeZone: v.optional(v.string()),
  defaultComputerId: v.optional(computerChoiceValidator),
};

export const userPresenceFields = {
  userId: v.id("users"),
  lastSeenAt: v.optional(v.number()),
  lastSeenPath: v.optional(v.string()),
};

export const userProviderAccountFields = {
  userId: v.id("users"),
  provider: aiProviderValidator,
  label: v.string(),
  credentials: v.array(v.object({ key: v.string(), value: v.string() })),
  shared: v.optional(v.boolean()),
  lastUsedAt: v.optional(v.number()),
  lastUsedByUserId: v.optional(v.id("users")),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const githubUserTokenFields = {
  userId: v.id("users"),
  accessToken: v.string(),
  accessTokenExpiresAt: v.number(),
  refreshToken: v.optional(v.string()),
  refreshTokenExpiresAt: v.optional(v.number()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const githubOauthStateFields = {
  nonce: v.string(),
  userId: v.id("users"),
  installationId: v.optional(v.number()),
  expiresAt: v.number(),
};

export const connectorProviderValidator = v.union(
  v.literal("linear"),
  v.literal("figma"),
  v.literal("paper"),
  v.literal("sentry"),
  v.literal("posthog"),
  v.literal("vercel"),
  v.literal("axiom"),
  v.literal("supabase"),
  v.literal("github"),
);

export const teamConnectorSettingValidator = v.object({
  provider: connectorProviderValidator,
  allowWrites: v.optional(v.boolean()),
});

export const repoConnectorSettingValidator = v.object({
  provider: connectorProviderValidator,
  scope: v.optional(v.string()),
});

export const appConnectorSettingValidator = v.object({
  provider: connectorProviderValidator,
  allowWrites: v.optional(v.boolean()),
  scope: v.optional(v.string()),
});

export const connectorActorValidator = v.union(
  v.literal("user"),
  v.literal("app"),
);

export const connectedAccountStatusValidator = v.union(
  v.literal("active"),
  v.literal("needsReconnect"),
);

export const connectedAccountFields = {
  userId: v.id("users"),
  teamId: v.id("teams"),
  provider: connectorProviderValidator,
  actor: connectorActorValidator,
  workspaceId: v.optional(v.string()),
  workspaceName: v.optional(v.string()),
  accountLabel: v.optional(v.string()),
  accessToken: v.string(),
  accessTokenExpiresAt: v.number(),
  refreshToken: v.optional(v.string()),
  refreshTokenExpiresAt: v.optional(v.number()),
  scopes: v.optional(v.string()),
  status: v.optional(connectedAccountStatusValidator),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const connectorOauthStateFields = {
  nonce: v.string(),
  userId: v.id("users"),
  provider: connectorProviderValidator,
  actor: connectorActorValidator,
  returnPath: v.optional(v.string()),
  teamId: v.optional(v.id("teams")),
  codeVerifier: v.optional(v.string()),
  expiresAt: v.number(),
};

export const repoEntityTypeValidator = v.union(
  v.literal("sessions"),
  v.literal("docs"),
  v.literal("projects"),
  v.literal("automations"),
);

export const repoEntityCounterFields = {
  repoId: v.id("githubRepos"),
  entityType: repoEntityTypeValidator,
  nextNumId: v.number(),
};

export const entityNumIdFields = {
  numId: v.optional(v.number()),
};

export const softDeleteFields = {
  deletedAt: v.optional(v.number()),
};

import type { Infer } from "convex/values";

export const backgroundAgentEntryFields = {
  toolUseId: v.string(),
  taskId: v.optional(v.string()),
  description: v.optional(v.string()),
  status: v.string(),
  backgrounded: v.optional(v.boolean()),
  startedAt: v.number(),
  settledAt: v.optional(v.number()),
};

export const backgroundAgentEntryValidator = v.object(
  backgroundAgentEntryFields,
);

export type BackgroundAgentEntry = Infer<typeof backgroundAgentEntryValidator>;

export const agentGoalValidator = v.object({
  objective: v.string(),
  status: v.union(v.literal("active"), v.literal("complete")),
  checks: v.number(),
  lastCheck: v.optional(v.string()),
});

export type AgentGoal = Infer<typeof agentGoalValidator>;

export const turnStateValidator = v.union(
  v.literal("staged"),
  v.literal("launching"),
  v.literal("running"),
  v.literal("finalizing"),
  v.literal("done"),
  v.literal("error"),
  v.literal("cancelled"),
);

export type TurnState = Infer<typeof turnStateValidator>;

export const chatParentIdValidator = v.union(
  v.id("sessionChats"),
  v.id("sessions"),
);

export type ChatParentId = Infer<typeof chatParentIdValidator>;

export const chatReadParentIdValidator = v.union(
  v.id("sessionChats"),
  v.id("sessions"),
  v.id("projects"),
);

export const turnEntityIdValidator = v.union(
  v.id("sessionChats"),
  v.id("sessions"),
  v.id("automationRuns"),
  v.id("docs"),
  v.id("evaluationReports"),
  v.id("prReviews"),
);

export const prReviewFindingValidator = v.object({
  title: v.string(),
  severity: v.union(v.literal("high"), v.literal("medium"), v.literal("low")),
  file: v.string(),
  line: v.union(v.number(), v.null()),
  failure: v.string(),
  evidence: v.string(),
});

/** Eva's one automatic review of a PR. `settled` holds what the author made of the findings. */
export const prReviewFields = {
  repoId: v.id("githubRepos"),
  pullRequestId: v.id("pullRequests"),
  prUrl: v.string(),
  headSha: v.string(),
  model: v.optional(aiModelValidator),
  state: v.union(
    v.object({ kind: v.literal("running") }),
    v.object({ kind: v.literal("skipped"), reason: v.string(), at: v.number() }),
    v.object({ kind: v.literal("failed"), error: v.string(), at: v.number() }),
    v.object({ kind: v.literal("clean"), at: v.number() }),
    v.object({
      kind: v.literal("reported"),
      findings: v.array(prReviewFindingValidator),
      at: v.number(),
    }),
    v.object({
      kind: v.literal("settled"),
      findings: v.array(prReviewFindingValidator),
      confirmed: v.number(),
      rejected: v.number(),
      at: v.number(),
    }),
  ),
  activeWorkflowId: v.optional(v.string()),
  createdAt: v.number(),
};

export const taskRunMarkerValidator = v.object({ mode: runModeValidator });

export const taskEventValidator = v.object({
  field: taskActivityFieldValidator,
  oldValue: v.optional(v.string()),
  newValue: v.optional(v.string()),
  actorId: v.optional(v.id("users")),
});

/**
 * A message between a project's coordinator and one of its tasks. `to_task`:
 * the coordinator's message in the task's chat. `to_coordinator`: the task's
 * report or question in the coordinator's chat. `_projects/exchange.ts` reads
 * both directions as one read-only thread.
 */
export const coordinatorLinkValidator = v.object({
  projectId: v.id("projects"),
  sessionId: v.optional(v.id("sessions")),
  direction: v.union(v.literal("to_task"), v.literal("to_coordinator")),
});

/**
 * The copy, in the coordinator's own chat, of a message it sent to one task
 * (`send_chat_message`). It shows on the "Messaged" line; the task gets the
 * message itself as a `coordinatorLink` row.
 */
export const sentToTaskValidator = v.object({
  projectId: v.id("projects"),
  sessionId: v.optional(v.id("sessions")),
});

/** Who sent a message no person typed; the chat names it on the system line. */
export const systemSenderValidator = v.union(
  v.object({ kind: v.literal("ave") }),
  v.object({ kind: v.literal("agent"), name: v.string() }),
  v.object({ kind: v.literal("prCheck") }),
  v.object({
    kind: v.literal("projectUpdate"),
    sessionId: v.optional(v.id("sessions")),
  }),
  v.object({ kind: v.literal("automation"), name: v.string() }),
  v.object({
    kind: v.literal("routine"),
    routineId: v.id("projectRoutines"),
    name: v.string(),
  }),
);
export type SystemSender = Infer<typeof systemSenderValidator>;

/** The coordinator's MCP send to one project session, as raw ids from the caller. */
export const coordinatorTaskArgValidator = v.object({
  projectId: v.string(),
  sessionId: v.string(),
});

const foldedActivity = v.optional(v.object({
  id: v.id("messageActivityLogs"),
  contextLost: v.optional(v.literal(true)),
}));

export const turnFields = {
  daemonPromptId: v.optional(v.id("daemonTurnPrompts")),
  pendingActivity: foldedActivity,
  promptKind: v.optional(v.union(v.literal("wake"), v.literal("continue"), v.literal("command"))),
  activityId: v.optional(v.id("openTurnActivity")),
  entityId: turnEntityIdValidator,
  sessionId: v.optional(v.id("sessions")),
  streamingEntityId: v.string(),
  state: turnStateValidator,
  open: v.boolean(),
  turnStartedAt: v.number(),
  leaseExpiresAt: v.number(),
  leaseGeneration: v.number(),
  finishedAt: v.optional(v.number()),
  error: v.optional(v.string()),
  workflowId: v.optional(v.string()),
  placeholderMessageId: v.optional(v.id("messages")),
  replyTo: v.optional(v.id("messages")),
  askedBy: v.optional(v.id("users")),
  askedInPerson: v.optional(v.boolean()),
  steeredBy: v.optional(v.array(v.id("users"))),
  prompt: v.optional(v.string()),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  model: aiModelValidator,
  sandboxId: v.optional(v.string()),
  repoId: v.id("githubRepos"),
  taskRun: v.optional(taskRunMarkerValidator),
  silentSince: v.optional(v.number()),
};

export const coordinatorContextValidator = v.object({
  summaryHash: v.optional(v.string()),
  tableHash: v.optional(v.string()),
  rulesHash: v.optional(v.string()),
  briefHash: v.optional(v.string()),
  repoPromptHash: v.optional(v.string()),
  instructionsHash: v.optional(v.string()),
  platformHash: v.optional(v.string()),
  taskBriefHash: v.optional(v.string()),
});

/** Only older staged turns and outstanding receipts carry their `prompt` inline. */
export const pendingTurnFields = {
  prompt: v.optional(v.string()),
  requestedAt: v.number(),
  turnId: v.optional(v.id("turns")),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  model: v.optional(aiModelValidator),
  interactionMode: v.optional(interactionModeValidator),
  coordinatorContext: v.optional(coordinatorContextValidator),
  awaitingBranch: v.optional(v.boolean()),
  daemonLaunch: v.optional(
    v.object({
      userId: v.id("users"),
      ...modelTraitsExecutionFields,
      providerAccountId: v.optional(v.id("userProviderAccounts")),
      credentialOwnerUserId: v.optional(v.id("users")),
    }),
  ),
};

export const pendingTurnValidator = v.optional(v.object(pendingTurnFields));

/** What the last claim took from the chat, kept until the next claim shows the reply arrived. */
export const lastClaimValidator = v.object({
  claimId: v.string(),
  stopTaskToolUseIds: v.array(v.string()),
  cancelRequested: v.boolean(),
  turn: v.optional(
    v.object({
      prompt: v.optional(v.string()),
      attachmentUrls: v.array(v.string()),
      turnId: v.id("turns"),
      leaseGeneration: v.number(),
    }),
  ),
});

export type LastClaim = Infer<typeof lastClaimValidator>;

export const chatDaemonEntityFields = {
  pendingTurn: pendingTurnValidator,
  syntheticTurnMessageId: v.optional(v.id("messages")),
  backgroundAgents: v.optional(v.array(backgroundAgentEntryValidator)),
  goal: v.optional(agentGoalValidator),
  pendingTaskStops: v.optional(v.array(v.string())),
  cancelRequestedAt: v.optional(v.number()),
  steerRequestedAt: v.optional(v.number()),
  queueHeldAt: v.optional(v.number()),
  usageRefreshRequestedAt: v.optional(v.number()),
  claimPausedUntil: v.optional(v.number()),
};

export const prStateValidator = v.union(
  v.literal("draft"),
  v.literal("open"),
  v.literal("merged"),
  v.literal("closed"),
);

export const prOwnerValidator = v.union(
  v.object({
    kind: v.literal("session"),
    sessionId: v.id("sessions"),
    sessionRepoId: v.optional(v.id("sessionRepos")),
  }),
  v.object({
    kind: v.literal("project"),
    projectId: v.id("projects"),
  }),
);

export const prOwnerRefValidator = v.union(
  v.object({ kind: v.literal("session"), sessionId: v.id("sessions") }),
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
);

export const prOriginValidator = v.union(
  v.literal("eva"),
  v.literal("agent"),
);

export const prCiStateValidator = v.union(
  v.literal("pending"),
  v.literal("green"),
  v.literal("red"),
  v.literal("none"),
);

export const prWatchValidator = v.object({
  startedAt: v.number(),
  headSha: v.optional(v.string()),
  failedChecks: v.array(v.string()),
  ciState: v.optional(prCiStateValidator),
  passed: v.optional(v.boolean()),
  conflicting: v.boolean(),
  remarksThrough: v.number(),
  commentWakes: v.number(),
  botWakes: v.optional(v.number()),
  checkAt: v.optional(v.number()),
  checkingSince: v.optional(v.number()),
  unreadableSince: v.optional(v.number()),
});

const prLifecycleTransitionValidator = v.union(
  v.object({ kind: v.literal("close") }),
  v.object({ kind: v.literal("reopen"), asReady: v.boolean() }),
  v.object({ kind: v.literal("ready") }),
  v.object({ kind: v.literal("draft") }),
);

/** Eva's own merge of an automation's PR. No value: not tried yet. */
export const prAutoMergeValidator = v.union(
  v.object({
    kind: v.literal("merging"),
    headSha: v.string(),
    startedAt: v.number(),
  }),
  v.object({
    kind: v.literal("held"),
    headSha: v.string(),
    reason: v.string(),
  }),
);

export const pullRequestFields = {
  repoId: v.id("githubRepos"),
  prUrl: v.string(),
  prNumber: v.number(),
  headBranch: v.optional(v.string()),
  baseBranch: v.optional(v.string()),
  title: v.optional(v.string()),
  state: prStateValidator,
  stateOnArchive: v.optional(v.union(v.literal("draft"), v.literal("open"))),
  primary: v.boolean(),
  origin: prOriginValidator,
  owner: prOwnerValidator,
  watch: v.optional(prWatchValidator),
  autoMerge: v.optional(prAutoMergeValidator),
  lifecycle: v.optional(
    v.object({ wanted: prLifecycleTransitionValidator, startedAt: v.number() }),
  ),
  githubStateAt: v.optional(v.number()),
  githubDetailsAt: v.optional(v.number()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

const prSummaryFields = {
  prUrl: v.optional(v.string()),
  prState: v.optional(prStateValidator),
  prCount: v.optional(v.number()),
};

export const pinnedQuestionValidator = v.object({
  payload: v.string(),
  askedAt: v.number(),
  messageId: v.optional(v.id("messages")),
});

export const sessionChatFields = {
  activityHistoryChecked: v.optional(v.literal(true)),
  agentRosterId: v.optional(v.id("chatAgentRosters")),
  sessionId: v.id("sessions"),
  repoId: v.id("githubRepos"),
  userId: v.id("users"),
  createdBy: v.optional(v.id("users")),
  updatedAt: v.optional(v.number()),
  lastTurnFinishedAt: v.optional(v.number()),
  lastPersonMessageAt: v.optional(v.number()),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  provider: v.optional(aiProviderValidator),
  lastModel: v.optional(aiModelValidator),
  lastReasoningLevel: v.optional(reasoningLevelValidator),
  lastThinkingEnabled: v.optional(v.boolean()),
  lastUse1mContext: v.optional(v.boolean()),
  lastFastMode: v.optional(v.boolean()),
  claudePersistenceSeed: v.optional(v.string()),
  pinnedQuestion: v.optional(pinnedQuestionValidator),
  lastClaim: v.optional(lastClaimValidator),
  posterIds: v.optional(v.array(v.id("users"))),
  coordinatorContext: v.optional(
    v.object({ ...coordinatorContextValidator.fields, fromTime: v.number() }),
  ),
  ...chatDaemonEntityFields,
};

export const taskRunValidator = v.object({
  state: v.literal("scheduled"),
  at: v.number(),
  jobId: v.id("_scheduled_functions"),
});

/** The people a piece of work waits on, oldest ask first. */
export const workReviewValidator = v.object({
  askedAt: v.number(),
  waitingOn: v.array(
    v.object({
      userId: v.id("users"),
      askedAt: v.number(),
      askedBy: v.optional(v.id("users")),
    }),
  ),
});

/**
 * What a session is, and a work session's record (B14). Every work session
 * (standalone, project task, Draft) has `workStatus`; a project's coordinator
 * chat has `coordinatorOf`, its preview `previewOf`, and a Manager Ave chat
 * `aveThreadOf`. `personal`, on a session or a project, keeps it off the
 * team's Board until someone is mentioned in it, its owner adds it or, for a
 * session, it is Done.
 * `legacyTaskNumber` is the old task `numId`, kept so old
 * `/projects/P/<task number>` links redirect. The old `owner` field went
 * after schema-narrowing-ok: sessionOwnerMarkers, and the leftover task ids
 * across tables after schema-narrowing-ok: clearTaskIdFields.
 */
export const sessionWorkFields = {
  projectActivityId: v.optional(v.id("projectTaskActivity")),
  lastReplyFailedRun: v.optional(v.boolean()),
  projectId: v.optional(v.id("projects")),
  coordinatorOf: v.optional(v.id("projects")),
  previewOf: v.optional(v.id("projects")),
  aveThreadOf: v.optional(v.id("aveThreads")),
  workStatus: v.optional(taskStatusValidator),
  review: v.optional(workReviewValidator),
  personal: v.optional(v.literal(true)),
  description: v.optional(v.string()),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  tags: v.optional(v.array(v.string())),
  priority: v.optional(priorityValidator),
  origin: v.optional(taskOriginValidator),
  run: v.optional(taskRunValidator),
  createdAt: v.optional(v.number()),
  shippedAt: v.optional(v.number()),
  closedAt: v.optional(v.number()),
  approvedAt: v.optional(v.number()),
  handedToCoordinatorAt: v.optional(v.number()),
  mergedIntoSessionId: v.optional(v.id("sessions")),
  inboxProjectRepoId: v.optional(v.id("githubRepos")),
  coordinatorRetries: v.optional(v.number()),
  phaseLabel: v.optional(v.string()),
  legacyTaskNumber: v.optional(v.number()),
};

export const sessionFields = {
  ...entityNumIdFields,
  ...softDeleteFields,
  ...sessionWorkFields,
  repoId: v.id("githubRepos"),
  userId: v.id("users"),
  title: v.string(),
  titleRegeneration: v.optional(v.object({ startedAt: v.number() })),
  branchName: v.optional(v.string()),
  baseBranch: v.optional(v.string()),
  stackOnPrNumber: v.optional(v.number()),
  prUrl: v.optional(v.string()),
  prState: v.optional(prStateValidator),
  prCount: v.optional(v.number()),
  sandboxId: v.optional(v.string()),
  sandboxError: v.optional(v.string()),
  ptySessionId: v.optional(v.string()),
  updatedAt: v.optional(v.number()),
  status: sessionStatusValidator,
  sandboxStartAttempt: v.optional(v.number()),
  archive: v.optional(
    v.object({
      archivedAt: v.number(),
      sandboxDeleteAfter: v.optional(v.number()),
      sandboxDeletedAt: v.optional(v.number()),
    }),
  ),
  createdBy: v.optional(v.id("users")),
  planContent: v.optional(v.string()),
  lastInteractionMode: v.optional(interactionModeValidator),
  previewPath: v.optional(v.string()),
  previewPanePaths: v.optional(v.array(previewPanePathValidator)),
  terminalHistoryTail: v.optional(v.string()),
  devPort: v.optional(v.number()),
  devCommand: v.optional(v.string()),
  terminalPanes: v.optional(v.array(terminalPaneValidator)),
  deploymentPoll: v.optional(deploymentPoll),
  deploymentStatus: v.optional(deploymentStatusValidator),
  deploymentUrl: v.optional(v.string()),
  ...chatDaemonEntityFields,
  lastTurnFinishedAt: v.optional(v.number()),
  lastPersonMessageAt: v.optional(v.number()),
  agentBrowsingAt: v.optional(v.number()),
  sandboxSetupPending: v.optional(v.boolean()),
  sandboxServicesPending: v.optional(v.boolean()),
  watchedByAve: v.optional(v.id("aveThreads")),
  sandboxBranch: v.optional(v.string()),
  sandboxGitSync: v.optional(sandboxGitSyncValidator),
  repoGroupId: v.optional(v.id("repoGroups")),
  linkedRepoCount: v.optional(v.number()),
  forkedFromSessionId: v.optional(v.id("sessions")),
  forkSourceSandboxId: v.optional(v.string()),
  forkRestartsSource: v.optional(v.boolean()),
  computerId: v.optional(v.id("computers")),
  controlsComputer: v.optional(v.boolean()),
  ownFolder: v.optional(v.string()),
  groupingProjectId: v.optional(v.id("projects")),
};

export const sessionRepoFields = {
  sessionId: v.id("sessions"),
  repoId: v.id("githubRepos"),
  owner: v.string(),
  name: v.string(),
  installationId: v.number(),
  path: v.string(),
  branchName: v.string(),
  baseBranch: v.string(),
  installDependencies: v.boolean(),
  clonedAt: v.optional(v.number()),
  devPort: v.optional(v.number()),
  devCommand: v.optional(v.string()),
};

export const repoGroupFields = {
  name: v.string(),
  createdBy: v.id("users"),
  teamId: v.optional(v.id("teams")),
  primaryRepoId: v.id("githubRepos"),
  linkedRepoIds: v.array(v.id("githubRepos")),
  installDependencies: v.optional(v.boolean()),
  seededSnapshotName: v.optional(v.string()),
  seededFingerprint: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.optional(v.number()),
};

export const harnessSkillValidator = v.object({
  name: v.string(),
  description: v.string(),
  argumentHint: v.optional(v.string()),
});

export const harnessSkillCatalogFields = {
  provider: aiProviderValidator,
  cliVersion: v.string(),
  skills: v.array(harnessSkillValidator),
  updatedAt: v.number(),
};

export const harnessSkillReportTokenFields = {
  tokenHash: v.string(),
  provider: aiProviderValidator,
  sandboxId: v.string(),
  repoId: v.id("githubRepos"),
  expiresAt: v.number(),
};

export const repoSkillFields = {
  repoId: v.id("githubRepos"),
  title: v.string(),
  description: v.optional(v.string()),
  content: v.optional(v.string()),
  sourcePath: v.optional(v.string()),
  sourceSha: v.optional(v.string()),
  available: v.optional(v.boolean()),
  lastSyncedAt: v.optional(v.number()),
  unavailableSince: v.optional(v.number()),
  prompt: v.optional(v.string()),
  createdAt: v.number(),
};

export const repoSkillContentFields = {
  skillId: v.id("repoSkills"),
  content: v.string(),
};

export const repoSystemSkillFields = {
  repoId: v.id("githubRepos"),
  name: v.string(),
  installedBy: v.id("users"),
  installedAt: v.number(),
};

export const seededAppStatusValidator = v.union(
  v.literal("running"),
  v.literal("seeded"),
  v.literal("fallback"),
);

export const seededAppResultValidator = v.object({
  repoId: v.id("githubRepos"),
  app: v.optional(v.string()),
  status: v.optional(seededAppStatusValidator),
  seededSnapshotName: v.union(v.string(), v.null()),
});

export const snapshotBuildFields = {
  repoSnapshotId: v.id("repoSnapshots"),
  status: snapshotBuildStatusValidator,
  triggeredBy: snapshotBuildTriggerValidator,
  kind: v.optional(snapshotBuildKindValidator),
  logs: v.string(),
  error: v.optional(v.string()),
  workflowRunId: v.optional(v.number()),
  workflowId: v.optional(v.string()),
  prepSandbox: v.optional(
    v.object({ sandboxId: v.string(), repoId: v.id("githubRepos") }),
  ),
  startedAt: v.number(),
  completedAt: v.optional(v.number()),
  retryCount: v.optional(v.number()),
  seededApps: v.optional(v.array(seededAppResultValidator)),
};

export const sandboxSizeValidator = v.union(
  v.literal("small"),
  v.literal("medium"),
  v.literal("large"),
);

export const sandboxProviderValidator = v.union(
  v.literal("vercel"),
  v.literal("agent37"),
  v.literal("boat"),
);

export const githubRepoFields = {
  owner: v.string(),
  name: v.string(),
  installationId: v.number(),
  githubId: v.optional(v.number()),
  connected: v.optional(v.boolean()),
  connectedBy: v.optional(v.id("users")),
  teamId: v.optional(v.id("teams")),
  rootDirectory: v.optional(v.string()),
  parentRepoId: v.optional(v.id("githubRepos")),
  defaultBaseBranch: v.optional(v.string()),
  defaultModel: v.optional(aiModelValidator),
  defaultReasoningLevel: v.optional(reasoningLevelValidator),
  defaultThinkingEnabled: v.optional(v.boolean()),
  defaultUse1mContext: v.optional(v.boolean()),
  defaultFastMode: v.optional(v.boolean()),
  sessionsVncEnabled: v.optional(v.boolean()),
  sessionsVscodeEnabled: v.optional(v.boolean()),
  agentMemoryEnabled: v.optional(v.boolean()),
  prReviewEnabled: v.optional(v.boolean()),
  sandboxSize: v.optional(sandboxSizeValidator),
  sandboxProvider: v.optional(sandboxProviderValidator),
  hidden: v.optional(v.boolean()),
  deploymentProjectName: v.optional(v.string()),
  domains: v.optional(v.array(v.string())),
  mcpRootPrompt: v.optional(v.string()),
  startupCommands: v.optional(v.array(v.string())),
  backgroundCommands: v.optional(v.array(v.string())),
  stopCommands: v.optional(v.array(v.string())),
  computerCommands: v.optional(
    v.object({ build: v.array(v.string()), seed: v.array(v.string()) }),
  ),
  seededSnapshotName: v.optional(v.string()),
  seededFingerprint: v.optional(v.string()),
  evaConfigReadAt: v.optional(v.number()),
  evaConfig: v.optional(
    v.object({
      ref: v.string(),
      syncedAt: v.number(),
      error: v.optional(v.string()),
      appListed: v.optional(v.boolean()),
      mcpServers: v.array(
        v.object({
          name: v.string(),
          kind: v.union(v.literal("http"), v.literal("stdio")),
          target: v.string(),
        }),
      ),
    }),
  ),
  devPort: v.optional(v.number()),
  devCommand: v.optional(v.string()),
  systemPrompt: v.optional(v.string()),
  logoStorageId: v.optional(v.id("_storage")),
  logoReadAt: v.optional(v.number()),
  label: v.optional(v.string()),
  connectors: v.optional(v.array(repoConnectorSettingValidator)),
  computerId: v.optional(v.id("computers")),
};

export const teamFields = {
  name: v.string(),
  connectors: v.optional(v.array(teamConnectorSettingValidator)),
  createdBy: v.id("users"),
  createdAt: v.number(),
  isPersonal: v.optional(v.boolean()),
  logoStorageId: v.optional(v.id("_storage")),
  backgroundStorageId: v.optional(v.id("_storage")),
};

export const projectPreviewSyncValidator = v.union(
  v.object({
    kind: v.literal("syncing"),
    attempt: v.number(),
    commit: v.optional(v.string()),
    startedAt: v.number(),
    restart: v.optional(v.boolean()),
  }),
  v.object({
    kind: v.literal("ready"),
    attempt: v.number(),
    commit: v.string(),
    at: v.number(),
  }),
  v.object({
    kind: v.literal("failed"),
    attempt: v.number(),
    commit: v.optional(v.string()),
    logTail: v.string(),
    at: v.number(),
  }),
);

/** How far the work a session does for a preview comment is (`_projects/commentWork.ts`). */
export const commentWorkStageValidator = v.union(
  v.object({ kind: v.literal("queued") }),
  v.object({ kind: v.literal("building") }),
  v.object({
    kind: v.literal("merged"),
    awaitingPreviewOf: v.optional(v.id("projects")),
    mergeCommit: v.optional(v.string()),
    previewAttemptAtMerge: v.optional(v.number()),
  }),
  v.object({ kind: v.literal("in_preview") }),
);

export const projectPreviewSyncModeValidator = v.union(
  v.literal("pull"),
  v.literal("restart"),
);

/** The coordinator's words on the project ledger: "Now" and "Up next". */
export const projectLedgerStatusValidator = v.object({
  headline: v.string(),
  now: v.string(),
  upNext: v.array(v.string()),
  updatedAt: v.number(),
});

/** One forecast of a project's finish. Append-only: the newest row counts. */
export const projectEstimateFields = {
  projectId: v.id("projects"),
  earliestAt: v.number(),
  latestAt: v.number(),
  reason: v.string(),
  createdAt: v.number(),
};

export const projectFields = {
  doneTaskCount: v.optional(v.number()),
  hasInboxSources: v.optional(v.boolean()),
  inboxIndexed: v.optional(v.literal(true)),
  ...entityNumIdFields,
  personal: v.optional(v.literal(true)),
  archivedAt: v.optional(v.number()),
  completedAt: v.optional(v.number()),
  repoId: v.id("githubRepos"),
  summaryDocId: v.optional(v.id("docs")),
  ledgerStatus: v.optional(projectLedgerStatusValidator),
  phaseLabels: v.optional(v.array(v.string())),
  userId: v.id("users"),
  title: v.string(),
  description: v.optional(v.string()),
  branchName: v.optional(v.string()),
  baseBranch: v.optional(v.string()),
  ...prSummaryFields,
  priority: v.optional(priorityValidator),
  rawInput: v.string(),
  projectLead: v.optional(v.id("users")),
  members: v.optional(v.array(v.id("users"))),
  projectStartDate: v.optional(v.number()),
  projectEndDate: v.optional(v.number()),
  branchVersion: v.optional(v.number()),
  usesProjectBranch: v.optional(v.boolean()),
  updatedAt: v.optional(v.number()),
  tags: v.optional(v.array(v.string())),
  lastTurnFinishedAt: v.optional(v.number()),
  lastPersonMessageAt: v.optional(v.number()),
  timeZone: v.optional(v.string()),
  watchedByAve: v.optional(v.id("aveThreads")),
  preview: v.optional(projectPreviewSyncValidator),
  previewStopped: v.optional(v.boolean()),
};

/**
 * Repo events an automation can react to (see `_automationEvents/events.ts`).
 * `ci_failed` and `pr_feedback` only ever fire for PRs Eva opened.
 */
export const repoEventKindValidator = v.union(
  v.literal("ci_failed"),
  v.literal("pr_feedback"),
  v.literal("issue_labeled"),
  v.literal("pr_opened"),
  v.literal("pr_merged"),
  v.literal("pr_updated"),
  v.literal("mentioned"),
  v.literal("production_alert"),
  v.literal("deploy_failed"),
  v.literal("main_ci_failed"),
);

export const automationTriggerValidator = v.union(
  v.object({ kind: v.literal("cron") }),
  v.object({
    kind: v.literal("event"),
    events: v.array(repoEventKindValidator),
    label: v.optional(v.string()),
  }),
);

export const automationFields = {
  inboxEmail: v.optional(v.union(v.null(), v.object({
    status: v.union(v.literal("draft"), v.literal("failed")),
    at: v.number(),
  }))),
  ...entityNumIdFields,
  ...softDeleteFields,
  repoId: v.id("githubRepos"),
  title: v.string(),
  description: v.string(),
  cronSchedule: v.string(),
  trigger: v.optional(automationTriggerValidator),
  model: v.optional(aiModelValidator),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  reasoningLevel: v.optional(reasoningLevelValidator),
  thinkingEnabled: v.optional(v.boolean()),
  use1mContext: v.optional(v.boolean()),
  fastMode: v.optional(v.boolean()),
  enabled: v.boolean(),
  readOnly: v.optional(v.boolean()),
  actionsEnabled: v.optional(v.boolean()),
  shared: v.optional(v.boolean()),
  sendEmail: v.optional(v.boolean()),
  autoStartTasks: v.optional(v.boolean()),
  autoMerge: v.optional(v.boolean()),
  alertSecretHash: v.optional(v.string()),
  emailAutoSend: v.optional(v.boolean()),
  makeVideo: v.optional(v.boolean()),
  cronJobId: v.optional(v.string()),
  systemKey: v.optional(v.string()),
  createdBy: v.id("users"),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const automationRunEmailValidator = v.object({
  status: v.union(
    v.literal("draft"),
    v.literal("sending"),
    v.literal("sent"),
    v.literal("failed"),
    v.literal("discarded"),
  ),
  subject: v.string(),
  body: v.string(),
  undeliveredUserIds: v.optional(v.array(v.id("users"))),
  attempt: v.optional(v.number()),
});

/** The video of a run's report. A person publishes it to What's New. */
export const automationRunVideoValidator = v.union(
  v.object({ status: v.literal("making") }),
  v.object({
    status: v.union(v.literal("ready"), v.literal("published")),
    storageId: v.id("_storage"),
    posterId: v.optional(v.id("_storage")),
  }),
  v.object({ status: v.literal("failed"), error: v.string() }),
);

/** What a run did about a red default branch, and for which checks. */
export const automationRunCiFixValidator = v.object({
  kind: v.union(v.literal("started"), v.literal("gave_up")),
  failedChecks: v.array(v.string()),
});

export const automationRunFields = {
  activityLogId: v.optional(v.id("messageActivityLogs")),
  automationId: v.id("automations"),
  repoId: v.id("githubRepos"),
  status: runStatusValidator,
  startedAt: v.number(),
  finishedAt: v.optional(v.number()),
  resultSummary: v.optional(v.string()),
  prUrl: v.optional(v.string()),
  error: v.optional(v.string()),
  acknowledged: v.boolean(),
  sandboxId: v.optional(v.string()),
  activeWorkflowId: v.optional(v.string()),
  activityLog: v.optional(v.string()),
  findings: v.optional(v.array(automationFindingValidator)),
  email: v.optional(automationRunEmailValidator),
  video: v.optional(automationRunVideoValidator),
  eventKind: v.optional(repoEventKindValidator),
  eventKey: v.optional(v.string()),
  targetUrl: v.optional(v.string()),
  eventCursor: v.optional(v.number()),
  createdSessionId: v.optional(v.id("sessions")),
  ciFix: v.optional(automationRunCiFixValidator),
  superseded: v.optional(v.boolean()),
  headSha: v.optional(v.string()),
  headShas: v.optional(v.array(v.string())),
  checkRunId: v.optional(v.number()),
  checkRunSyncingAt: v.optional(v.number()),
  pushedSha: v.optional(v.string()),
  commentNodeId: v.optional(v.string()),
};

export const changelogVoteFields = {
  runId: v.id("automationRuns"),
  userId: v.id("users"),
  itemIndex: v.optional(v.number()),
  vote: v.union(
    v.literal("up"),
    v.literal("down"),
    v.literal("love"),
    v.literal("ok"),
    v.literal("meh"),
  ),
  updatedAt: v.number(),
};

export const meterTokenFields = {
  inputTokens: v.number(),
  outputTokens: v.number(),
  cachedInputReadTokens: v.number(),
  cachedInputWriteTokens: v.number(),
};

export const projectRunMeterFields = {
  projectId: v.id("projects"),
  totalUSD: v.number(),
  latestAt: v.number(),
  knownModel: v.boolean(),
  reading: v.object({
    model: v.string(),
    usedTokens: v.number(),
    contextWindow: v.number(),
    usage: v.object(meterTokenFields),
  }),
};

export const logUsageFields = {
  costUsd: v.optional(v.number()),
  model: v.optional(v.string()),
  provider: v.optional(v.string()),
  inputTokens: v.optional(v.number()),
  outputTokens: v.optional(v.number()),
  cacheReadTokens: v.optional(v.number()),
  cacheCreationTokens: v.optional(v.number()),
  durationMs: v.optional(v.number()),
  contextWindow: v.optional(v.number()),
};

/**
 * One completion's usage row. `rawResultEvent` is legacy: new rows keep the
 * raw JSON in `logResultEvents` so list and summary reads stay small, and
 * `dataMigrations:splitLogResultEvents` moves old rows' JSON across.
 */
export const logFields = {
  entityType: v.string(),
  entityId: v.string(),
  entityTitle: v.string(),
  rawResultEvent: v.optional(v.string()),
  repoId: v.id("githubRepos"),
  projectId: v.optional(v.id("projects")),
  createdAt: v.number(),
  ...logUsageFields,
};

export const logResultEventFields = {
  logId: v.id("logs"),
  rawResultEvent: v.string(),
};

export const previewPagePointValidator = v.object({ x: v.number(), y: v.number() });

const previewAnnotationFields = {
  pagePath: v.string(),
  element: v.string(),
  selector: v.optional(v.string()),
  path: v.optional(v.string()),
  text: v.optional(v.string()),
  point: v.optional(previewPagePointValidator),
  pageTitle: v.optional(v.string()),
  snapshot: v.optional(v.id("_storage")),
};

export const previewAnnotationValidator = v.object(previewAnnotationFields);

export const storedPreviewAnnotationValidator = v.object({
  ...previewAnnotationFields,
  resolvedAt: v.optional(v.number()),
  resolvedBy: v.optional(v.id("users")),
});

export const recordingChapterValidator = v.object({
  at: v.number(),
  title: v.string(),
  result: v.optional(v.union(v.literal("passed"), v.literal("failed"))),
  still: v.optional(v.array(v.object({ from: v.number(), to: v.number() }))),
});

export const messageFields = {
  foldedActivity,
  role: roleValidator,
  content: v.string(),
  timestamp: v.number(),
  finishedAt: v.optional(v.number()),
  activityLog: v.optional(v.string()),
  userId: v.optional(v.id("users")),
  parentId: chatParentIdValidator,
  clientId: v.optional(v.string()),
  annotation: v.optional(storedPreviewAnnotationValidator),
  isSystemAlert: v.optional(v.boolean()),
  alertTone: v.optional(v.literal("warning")),
  handoff: v.optional(v.object({ from: aiModelValidator, to: aiModelValidator })),
  errorDetail: v.optional(v.string()),
  stopped: v.optional(v.literal(true)),
  errorType: v.optional(errorTypeValidator),
  limitResetAt: v.optional(v.number()),
  continueQueued: v.optional(v.literal(true)),
  variations: v.optional(v.array(variationValidator)),
  imageStorageId: v.optional(v.id("_storage")),
  videoStorageId: v.optional(v.id("_storage")),
  mediaStorageIds: v.optional(v.array(v.id("_storage"))),
  mediaNames: v.optional(v.record(v.id("_storage"), v.string())),
  mediaChapters: v.optional(
    v.record(v.id("_storage"), v.array(recordingChapterValidator)),
  ),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  pendingQuestion: v.optional(v.string()),
  isSyntheticTurn: v.optional(v.boolean()),
  taskRun: v.optional(taskRunMarkerValidator),
  credentialSourceLabel: v.optional(v.string()),
  credentialAccountId: v.optional(v.id("userProviderAccounts")),
  model: v.optional(aiModelValidator),
  reasoningLevel: v.optional(reasoningLevelValidator),
  runTraits: v.optional(
    v.object({ thinkingEnabled: v.boolean(), use1mContext: v.boolean(), fastMode: v.boolean() }),
  ),
  sentViaOrchestrator: v.optional(v.boolean()),
  systemSender: v.optional(systemSenderValidator),
  coordinatorLink: v.optional(coordinatorLinkValidator),
  sentToTask: v.optional(sentToTaskValidator),
  orchestratorNotification: v.optional(v.boolean()),
  quietReply: v.optional(v.literal(true)),
  quiet: v.optional(v.literal(true)),
  beforeSha: v.optional(v.string()),
  afterSha: v.optional(v.string()),
  beforeShas: v.optional(v.array(repoShaValidator)),
  afterShas: v.optional(v.array(repoShaValidator)),
  replyTo: v.optional(v.id("messages")),
  answerId: v.optional(v.id("messages")),
  replyCount: v.optional(v.number()),
  lastReplyAt: v.optional(v.number()),
  replierIds: v.optional(v.array(v.id("users"))),
  threadSessionIds: v.optional(v.array(v.id("sessions"))),
  taskEvent: v.optional(taskEventValidator),
  replyQuote: v.optional(
    v.object({ messageId: v.id("messages"), text: v.string() }),
  ),
  reactions: v.optional(
    v.array(
      v.object({
        key: messageReactionKeyValidator,
        by: v.union(v.literal(EVA_REACTOR), v.id("users")),
      }),
    ),
  ),
};

/** One person's Manager Ave chat: its session (`aveThreadOf` set) runs in the sandbox. */
export const aveThreadFields = {
  userId: v.id("users"),
  sessionId: v.optional(v.id("sessions")),
  readAt: v.optional(v.number()),
  archivedAt: v.optional(v.number()),
  updatedAt: v.number(),
};

export const queuedMessageFields = {
  parentId: chatParentIdValidator,
  taskSessionId: v.optional(v.id("sessions")),
  content: v.string(),
  displayContent: v.optional(v.string()),
  annotation: v.optional(previewAnnotationValidator),
  createdAt: v.number(),
  order: v.optional(v.number()),
  userId: v.id("users"),
  model: v.optional(aiModelValidator),
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  reasoningLevel: v.optional(reasoningLevelValidator),
  thinkingEnabled: v.optional(v.boolean()),
  use1mContext: v.optional(v.boolean()),
  fastMode: v.optional(v.boolean()),
  responseLength: v.optional(v.string()),
  interactionMode: v.optional(interactionModeValidator),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  sentViaOrchestrator: v.optional(v.boolean()),
  fromPerson: v.optional(v.boolean()),
  systemSender: v.optional(systemSenderValidator),
  coordinatorLink: v.optional(coordinatorLinkValidator),
  steer: v.optional(v.union(v.literal("requested"), v.literal("delivering"))),
  shownAsSent: v.optional(v.boolean()),
  sentMessageIds: v.optional(v.array(v.id("messages"))),
  sentContents: v.optional(v.array(v.string())),
  replyTo: v.optional(v.id("messages")),
  taskRun: v.optional(taskRunMarkerValidator),
};

export const threadParticipantFields = {
  rootId: v.id("messages"),
  userId: v.id("users"),
  following: v.boolean(),
  lastReadAt: v.optional(v.number()),
};

export const chatReadFields = {
  userId: v.id("users"),
  parentId: chatReadParentIdValidator,
  repoId: v.id("githubRepos"),
  lastReadAt: v.number(),
  lastVisitedAt: v.optional(v.number()),
};

export const standupReadFields = {
  userId: v.id("users"),
  repoId: v.id("githubRepos"),
  lastReadAt: v.number(),
};

export const chatRecapKindValidator = v.union(
  v.literal("away"),
  v.literal("full"),
);
export const chatRecapFields = {
  userId: v.id("users"),
  parentId: chatParentIdValidator,
  kind: chatRecapKindValidator,
  since: v.number(),
  createdAt: v.number(),
  text: v.optional(v.string()),
};

export const sandboxIdlePauseModeValidator = v.union(
  v.literal("off"),
  v.literal("on"),
);

export const appSettingsFields = {
  sandboxAutoStopEnabled: v.boolean(),
  sandboxAutoStopTime: v.string(),
  sandboxAutoStopTimeZone: v.string(),
  sandboxAutoStopLastRunDate: v.optional(v.string()),
  sandboxIdlePauseMode: v.optional(sandboxIdlePauseModeValidator),
  sandboxIdleAfterAgentMinutes: v.optional(v.number()),
  sandboxIdleAfterInteractionMinutes: v.optional(v.number()),
  aveSandboxRepoId: v.optional(v.id("githubRepos")),
};

export const sandboxActivitySourceValidator = v.union(
  v.literal("chat"),
  v.literal("start"),
  v.literal("viewing"),
  v.literal("preview-tab"),
  v.literal("preview-page"),
  v.literal("terminal"),
  v.literal("files"),
  v.literal("services"),
);
export type SandboxActivitySource = Infer<
  typeof sandboxActivitySourceValidator
>;

export const sandboxActivityFields = {
  kind: v.literal("session"),
  entityId: v.string(),
  lastUserActivityAt: v.optional(v.number()),
  lastUserActivitySource: v.optional(sandboxActivitySourceValidator),
  lastUserActivityUserId: v.optional(v.id("users")),
  lastAgentFinishedAt: v.optional(v.number()),
};

export const sandboxGitCredentialsFields = {
  sandboxId: v.string(),
  installationId: v.number(),
  installationIds: v.optional(v.array(v.number())),
  secret: v.string(),
  repoOwner: v.optional(v.string()),
  repoName: v.optional(v.string()),
  createdAt: v.number(),
};

export const chatSourceFields = {
  sourceKind: v.optional(chatEntityKindValidator),
  sourceSessionId: v.optional(v.id("sessions")),
  sourceProjectId: v.optional(v.id("projects")),
};

export const chatLogEntryFields = {
  ...chatSourceFields,
  repoId: v.optional(v.id("githubRepos")),
  kind: chatLogEntryKindValidator,
  author: chatLogAuthorValidator,
  title: v.string(),
  body: v.optional(v.string()),
  supersedesId: v.optional(v.id("chatLogEntries")),
  messageId: v.optional(v.id("messages")),
  beforeSha: v.optional(v.string()),
  afterSha: v.optional(v.string()),
  createdAt: v.number(),
};

const feedbackSharedFields = {
  repoId: v.optional(v.id("githubRepos")),
  userId: v.id("users"),
  sentiment: feedbackSentimentValidator,
  comment: v.optional(v.string()),
  createdAt: v.number(),
};

export const feedbackChatFields = {
  origin: v.optional(v.literal("chat")),
  ...chatSourceFields,
  parentId: messageFields.parentId,
  messageId: v.optional(v.id("messages")),
  recapId: v.optional(v.id("chatRecaps")),
  author: feedbackAuthorValidator,
  ...feedbackSharedFields,
};

export const feedbackExternalFields = {
  origin: v.literal("external"),
  author: v.literal("agent"),
  client: v.optional(v.string()),
  ...feedbackSharedFields,
};

export const feedbackValidator = v.union(
  v.object(feedbackChatFields),
  v.object(feedbackExternalFields),
);

/**
 * The doc interview and test generation fields left after
 * schema-narrowing-ok: dropDocInterviewFields.
 */
export const docFields = {
  listEntryId: v.optional(v.id("documentListEntries")),
  ...entityNumIdFields,
  ...softDeleteFields,
  repoId: v.id("githubRepos"),
  kind: v.optional(docKindValidator),
  sessionId: v.optional(v.id("sessions")),
  ...chatSourceFields,
  chatParentId: v.optional(chatParentIdValidator),
  messageId: v.optional(v.id("messages")),
  title: v.string(),
  content: v.string(),
  html: v.optional(v.string()),
  recapWalkthrough: v.optional(v.array(recapWalkthroughStepValidator)),
  prUrl: v.optional(v.string()),
  prNumber: v.optional(v.number()),
  headSha: v.optional(v.string()),
  prRecapStatus: v.optional(prRecapStatusValidator),
  prRecapOrigin: v.optional(prRecapOriginValidator),
  prRecapError: v.optional(v.string()),
  prRecapModel: v.optional(aiModelValidator),
  ...modelTraitsExecutionFields,
  description: v.optional(v.string()),
  userFlows: v.optional(v.array(userFlowValidator)),
  activeWorkflowId: v.optional(v.string()),
  arenaPrRunsUserId: v.optional(v.id("users")),
  contentUpdatedAt: v.optional(v.number()),
  lastParsedAt: v.optional(v.number()),
  createdBy: v.optional(v.id("users")),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const docListItemFields = {
  _id: v.id("docs"),
  _creationTime: v.number(),
  numId: docFields.numId,
  deletedAt: docFields.deletedAt,
  repoId: docFields.repoId,
  kind: docFields.kind,
  sessionId: docFields.sessionId,
  title: docFields.title,
  contentPreview: v.union(v.string(), v.null()),
  hasContent: v.boolean(),
  prUrl: docFields.prUrl,
  prNumber: docFields.prNumber,
  headSha: docFields.headSha,
  prRecapStatus: docFields.prRecapStatus,
  prRecapOrigin: docFields.prRecapOrigin,
  prRecapError: docFields.prRecapError,
  description: docFields.description,
  createdBy: docFields.createdBy,
  createdAt: docFields.createdAt,
  updatedAt: docFields.updatedAt,
};

export const docSubscriberFields = {
  docId: v.id("docs"),
  userId: v.id("users"),
  subscribed: v.boolean(),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const docVersionFields = {
  docId: v.id("docs"),
  title: v.string(),
  content: v.string(),
  pmContent: v.string(),
  authorIds: v.array(v.id("users")),
  headSha: v.optional(v.string()),
  source: v.optional(docVersionSourceValidator),
  createdAt: v.number(),
};

export const docVersionDraftFields = {
  docId: v.id("docs"),
  authorIds: v.array(v.id("users")),
  updatedAt: v.number(),
};

export const draftFields = {
  userId: v.id("users"),
  repoId: v.id("githubRepos"),
  kind: v.literal("sessionChat"),
  projectId: v.optional(v.id("projects")),
  sessionId: v.optional(v.id("sessions")),
  chatId: v.optional(v.id("sessionChats")),
  content: v.string(),
  updatedAt: v.number(),
};

export const promptStashFields = {
  userId: v.id("users"),
  repoId: v.id("githubRepos"),
  content: v.string(),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
};

export const evaluationReportFields = {
  repoId: v.id("githubRepos"),
  docId: v.id("docs"),
  kind: v.optional(evaluationKindValidator),
  trigger: v.optional(evaluationTriggerValidator),
  status: evaluationStatusValidator,
  issues: v.optional(v.array(evalIssueValidator)),
  summary: v.optional(v.string()),
  error: v.optional(v.string()),
  activeWorkflowId: v.optional(v.string()),
  fixStatus: v.optional(evalFixStatusValidator),
  fixBranchName: v.optional(v.string()),
  prUrl: v.optional(v.string()),
  branchName: v.optional(v.string()),
  scenarioResults: v.optional(v.array(arenaScenarioResultValidator)),
  prNumber: v.optional(v.number()),
  headSha: v.optional(v.string()),
  checkRunId: v.optional(v.number()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const arenaScenarioFields = {
  repoId: v.id("githubRepos"),
  docId: v.id("docs"),
  title: v.string(),
  instructions: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const draftTarget = v.object({
  kind: v.literal("sessionChat"),
  sessionId: v.id("sessions"),
  chatId: v.id("sessionChats"),
});

export const artifactFields = {
  name: v.string(),
  description: v.optional(v.string()),
  boundTeamId: v.id("teams"),
  declaredTools: v.array(v.string()),
  htmlStorageId: v.id("_storage"),
  uploadedBy: v.id("users"),
  createdAt: v.number(),
  ...chatSourceFields,
  chatParentId: v.optional(
    v.union(
      v.id("sessionChats"),
      v.id("sessions"),
      v.id("projects"),
    ),
  ),
  messageId: v.optional(v.id("messages")),
};

export const artifactStateFields = {
  artifactId: v.id("artifacts"),
  ownerId: v.optional(v.id("users")),
  key: v.string(),
  value: v.string(),
  updatedBy: v.id("users"),
  updatedAt: v.number(),
};

export const appTabFields = {
  repoId: v.id("githubRepos"),
  name: v.string(),
  icon: v.string(),
  port: v.number(),
  enabled: v.boolean(),
  order: v.number(),
};

export const backgroundProcessFields = {
  sessionId: v.id("sessions"),
  key: v.string(),
  command: v.string(),
  shellId: v.optional(v.string()),
  pid: v.optional(v.number()),
  status: backgroundProcessStatusValidator,
  startedAt: v.number(),
  exitedAt: v.optional(v.number()),
};

export const agentUsageLimitFields = {
  provider: usageLimitProviderValidator,
  providerAccountId: v.optional(v.id("userProviderAccounts")),
  teamId: v.optional(v.id("teams")),
  capturedAt: v.number(),
  subscriptionType: v.optional(v.string()),
  status: v.optional(usageLimitStatusValidator),
  windows: v.optional(v.array(usageLimitWindowValidator)),
  completeness: v.optional(usageLimitCompletenessValidator),
};

export const chatUiPanelFields = {
  parentId: chatParentIdValidator,
  messageId: v.optional(v.id("messages")),
  title: v.optional(v.string()),
  spec: v.string(),
  elementCount: v.number(),
  createdAt: v.number(),
};

export const chatHtmlRenderFields = {
  parentId: chatParentIdValidator,
  messageId: v.optional(v.id("messages")),
  title: v.string(),
  height: v.number(),
  bodyId: v.id("chatHtmlRenderBodies"),
  createdAt: v.number(),
};

export const chatHtmlRenderBodyFields = {
  html: v.string(),
};

export const envVarRequestScopeValidator = v.union(
  v.literal("repo"),
  v.literal("team"),
);

export const envVarRequestFields = {
  parentId: chatParentIdValidator,
  messageId: v.optional(v.id("messages")),
  key: v.string(),
  reason: v.string(),
  scope: envVarRequestScopeValidator,
  repoId: v.id("githubRepos"),
  otherRepo: v.optional(v.string()),
  teamId: v.optional(v.id("teams")),
  sandboxId: v.optional(v.string()),
  status: v.union(
    v.literal("pending"),
    v.literal("saved"),
    v.literal("declined"),
  ),
  createdAt: v.number(),
  answeredAt: v.optional(v.number()),
};

export const sessionProposalFields = {
  parentId: v.union(
    v.id("sessionChats"),
    v.id("sessions"),
    v.id("projects"),
  ),
  messageId: v.optional(v.id("messages")),
  repoId: v.id("githubRepos"),
  title: v.string(),
  reason: v.string(),
  brief: v.string(),
  status: v.union(
    v.literal("pending"),
    v.literal("started"),
    v.literal("here"),
  ),
  sessionId: v.optional(v.id("sessions")),
  sessionNumId: v.optional(v.number()),
  createdAt: v.number(),
  answeredAt: v.optional(v.number()),
};

export const previewToolCallFields = {
  parentId: v.union(
    v.id("sessionChats"),
    v.id("sessions"),
    v.id("projects"),
  ),
  kind: v.union(v.literal("list"), v.literal("invoke")),
  name: v.optional(v.string()),
  argumentsJson: v.optional(v.string()),
  status: v.union(
    v.literal("pending"),
    v.literal("claimed"),
    v.literal("done"),
    v.literal("error"),
  ),
  claimedBy: v.optional(v.string()),
  resultJson: v.optional(v.string()),
  error: v.optional(v.string()),
  createdAt: v.number(),
};

export const projectTaskReportFields = {
  projectId: v.id("projects"),
  sessionId: v.optional(v.id("sessions")),
  kind: v.union(v.literal("report"), v.literal("ask")),
  text: v.string(),
  state: v.union(v.literal("open"), v.literal("answered"), v.literal("closed")),
  answeredBy: v.optional(v.union(v.literal("coordinator"), v.id("users"))),
  answeredAt: v.optional(v.number()),
  createdAt: v.number(),
};

export const projectTaskBatchFields = {
  projectId: v.id("projects"),
  sessionIds: v.optional(v.array(v.id("sessions"))),
  createdAt: v.number(),
};

export const projectCoordinatorWakeFields = {
  projectId: v.id("projects"),
  reason: v.union(
    v.literal("ask"),
    v.literal("failed"),
    v.literal("batch_done"),
    v.literal("triage"),
    v.literal("turn_end"),
    v.literal("scheduled_start"),
    v.literal("routine"),
    v.literal("preview_failed"),
  ),
  sessionId: v.optional(v.id("sessions")),
  key: v.string(),
  text: v.string(),
  createdAt: v.number(),
  sentAt: v.optional(v.number()),
  replyId: v.optional(v.id("messages")),
  captureHold: v.optional(
    v.object({ until: v.number(), deliveryWaiting: v.boolean() }),
  ),
};

export const projectRoutineEventValidator = v.union(
  v.literal("pr_merged"),
  v.literal("ci_failed"),
  v.literal("pr_feedback"),
);

export const projectRoutineTriggerValidator = v.union(
  v.object({ kind: v.literal("cron"), cron: v.string(), timeZone: v.string() }),
  v.object({
    kind: v.literal("event"),
    events: v.array(projectRoutineEventValidator),
  }),
);

export const projectRoutineGateValidator = v.union(
  v.literal("task_failed_or_stuck"),
  v.literal("pr_ci_failing"),
  v.literal("pr_new_review_comments"),
);

export const projectRoutineOutcomeValidator = v.union(
  v.literal("woke"),
  v.literal("skipped"),
  v.literal("failed"),
);

const routineFields = {
  title: v.string(),
  prompt: v.string(),
  createdBy: v.id("users"),
  enabled: v.boolean(),
  trigger: projectRoutineTriggerValidator,
  gate: v.optional(projectRoutineGateValidator),
  lastRunAt: v.optional(v.number()),
  lastOutcome: v.optional(projectRoutineOutcomeValidator),
  remarksReported: v.optional(v.record(v.id("pullRequests"), v.number())),
  nextRunAt: v.optional(v.number()),
  failureCount: v.number(),
  cronJobId: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

/** A routine belongs to one project (it wakes the coordinator) or one standalone session. */
export const projectRoutineValidator = v.union(
  v.object({ projectId: v.id("projects"), ...routineFields }),
  v.object({ sessionId: v.id("sessions"), ...routineFields }),
);

export const notificationFields = {
  userId: v.id("users"),
  toastAt: v.optional(v.number()),
  type: notificationTypeValidator,
  title: v.string(),
  message: v.optional(v.string()),
  read: v.boolean(),
  href: v.optional(v.string()),
  repoId: v.optional(v.id("githubRepos")),
  createdAt: v.number(),
  contextLabel: v.optional(v.string()),
  emailedAt: v.optional(v.number()),
  archivedAt: v.optional(v.number()),
  urgency: v.optional(notificationUrgencyValidator),
  chatTarget: v.optional(v.string()),
  askedBy: v.optional(v.id("users")),
  threadRootId: v.optional(v.id("messages")),
  remindedAt: v.optional(v.number()),
};

export const repoEnvVarFields = {
  repoId: v.id("githubRepos"),
  vars: v.array(envVarEntryValidator),
  updatedAt: v.number(),
};

export const repoSnapshotFields = {
  repoId: v.id("githubRepos"),
  schedule: snapshotScheduleValidator,
  enabled: v.optional(v.boolean()),
  cronJobId: v.optional(v.string()),
  buildCommands: v.optional(v.array(v.string())),
  seedCommands: v.optional(v.array(v.string())),
  baseSnapshotId: v.optional(v.string()),
  otherBaseSnapshotIds: v.optional(v.array(v.string())),
  createdAt: v.number(),
  updatedAt: v.number(),
};

/** A folder that a chat on the computer used. `repo` is `owner/name`. */
export const computerFolderValidator = v.object({
  repo: v.string(),
  path: v.string(),
});

/** What the set-up command does, in order, before the runner reports itself. */
export const computerInstallStepValidator = v.union(
  v.literal("linux"),
  v.literal("restart"),
  v.literal("docker"),
  v.literal("connect"),
);

/**
 * `refusedVersion` is a connector version that did not work there, so an older
 * one runs. `controllable` means that a chat can run commands on the computer itself.
 */
export const computerFields = {
  reportId: v.optional(v.id("computerReports")),
  userId: v.id("users"),
  name: v.string(),
  tokenHash: v.string(),
  sealedToken: v.string(),
  system: v.optional(
    v.object({
      platform: v.string(),
      vcpus: v.number(),
      memoryGb: v.number(),
      controllable: v.optional(v.boolean()),
    }),
  ),
  setup: v.optional(
    v.union(
      v.object({
        kind: v.literal("installing"),
        step: computerInstallStepValidator,
        at: v.number(),
      }),
      v.object({ kind: v.literal("preparing") }),
      v.object({ kind: v.literal("ready") }),
      v.object({ kind: v.literal("failed"), error: v.string() }),
    ),
  ),
  lastSeenAt: v.optional(v.number()),
  connectorVersion: v.optional(v.string()),
  usage: v.optional(
    v.object({
      cpuPercent: v.number(),
      memoryUsedGb: v.number(),
      diskUsedGb: v.optional(v.number()),
    }),
  ),
  createdAt: v.number(),
  repoId: v.optional(v.id("githubRepos")),
  folders: v.optional(v.array(computerFolderValidator)),
  refusedVersion: v.optional(v.string()),
};

export const computerLeftoverValidator = v.object({
  kind: v.union(v.literal("container"), v.literal("snapshot")),
  ref: v.string(),
});

/**
 * One app on one computer. New chats start from `ready`; a set-up command that
 * failed is its `warning`. A build waits until no agent works on the computer,
 * and `tries` counts how often one ended for a reason that can pass. One that failed
 * rests, unless its `fingerprint` shows that the app's commands changed since.
 * `leftovers` is what the computer has to delete when no build runs: each
 * container and image is in it from before it exists.
 */
export const computerSnapshotFields = {
  computerId: v.id("computers"),
  repoId: v.id("githubRepos"),
  ready: v.optional(
    v.object({
      ref: v.string(),
      fingerprint: v.string(),
      builtAt: v.number(),
      warning: v.optional(v.string()),
      differences: v.optional(v.string()),
    }),
  ),
  build: v.union(
    v.object({ kind: v.literal("idle") }),
    v.object({
      kind: v.literal("waiting"),
      from: v.number(),
      tries: v.number(),
      error: v.optional(v.string()),
    }),
    v.object({
      kind: v.literal("running"),
      workflowId: v.string(),
      tries: v.number(),
      fingerprint: v.optional(v.string()),
    }),
    v.object({
      kind: v.literal("failed"),
      at: v.number(),
      error: v.string(),
      fingerprint: v.optional(v.string()),
    }),
  ),
  leftovers: v.array(computerLeftoverValidator),
};

/** Tells a computer that its owner removed it. Only this makes it delete its chats. */
export const removedComputerFields = {
  tokenHash: v.string(),
  computerId: v.string(),
};

export const computerCommandFields = {
  computerId: v.id("computers"),
  createdAt: v.number(),
  request: v.bytes(),
  state: v.union(
    v.object({ kind: v.literal("waiting") }),
    v.object({ kind: v.literal("running") }),
    v.object({ kind: v.literal("answered"), reply: v.bytes() }),
    v.object({ kind: v.literal("answeredInFile"), file: v.id("_storage") }),
  ),
};

export const teamMemberFields = {
  teamId: v.id("teams"),
  userId: v.id("users"),
  role: teamMemberRoleValidator,
  joinedAt: v.number(),
};

export const teamEnvVarFields = {
  teamId: v.id("teams"),
  vars: v.array(envVarEntryValidator),
  updatedAt: v.number(),
};

export const workProfileFields = {
  teamId: v.id("teams"),
  userId: v.id("users"),
  role: v.optional(roleUserValidator),
  headline: v.string(),
  owns: v.string(),
  askMeAbout: v.string(),
  updatedAt: v.number(),
};

export const routedThreadFields = {
  teamId: v.id("teams"),
  repoId: v.id("githubRepos"),
  sourceKind: chatEntityKindValidator,
  sourceId: v.string(),
  sourceNumId: v.optional(v.number()),
  sourceTitle: v.string(),
  topicKey: v.string(),
  title: v.string(),
  status: routedThreadStatusValidator,
  lastMessageAt: v.number(),
  lastPreview: v.string(),
  createdAt: v.number(),
  resolvedAt: v.optional(v.number()),
};

export const routedParticipantFields = {
  threadId: v.id("routedThreads"),
  userId: v.id("users"),
  teamId: v.id("teams"),
  lastMessageAt: v.number(),
  needsReply: v.boolean(),
  addedAt: v.number(),
  repliedAt: v.optional(v.number()),
};

export const routedMessageFields = {
  threadId: v.id("routedThreads"),
  authorKind: routedAuthorKindValidator,
  authorUserId: v.optional(v.id("users")),
  body: v.string(),
  context: v.optional(v.string()),
  createdAt: v.number(),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
};
