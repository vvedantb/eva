import { v } from "convex/values";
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
  routedSourceKindValidator,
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
  scopeCheckValidator,
  terminalPaneValidator,
  previewPanePathValidator,
  usageLimitWindowValidator,
  userFlowValidator,
  variationValidator,
} from "./shapes";
import { shortcutOverridesValidator } from "./shortcuts";
import { recapWalkthroughStepValidator } from "../_prRecapWorkflow/walkthrough";
import { sessionOwnerValidator } from "../_sessions/owner";

const avePageContextArgFields = {
  path: v.string(),
  title: v.string(),
  timeZone: v.string(),
  selection: v.optional(v.string()),
};
export const avePageContextArgValidator = v.object(avePageContextArgFields);

/** The session, quick task, project or doc the page shows (`_ave/pageEntity.ts`). */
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

/** Stored on the user's Ave row: what the client sent plus what the server found at that path. */
export const avePageContextValidator = v.object({
  ...avePageContextArgFields,
  entity: v.optional(avePageEntityValidator),
});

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
};

/** Heartbeat/path writes. Isolated so they do not invalidate `users` subscribers. */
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
);

/** Whether one connector may write in all the team's apps. */
export const teamConnectorSettingValidator = v.object({
  provider: connectorProviderValidator,
  allowWrites: v.optional(v.boolean()),
});

/**
 * An app's project for one connector (Sentry project, Vercel project, ...).
 * Team switches were moved by schema-narrowing-ok: moveConnectorSettingsToTeams
 */
export const repoConnectorSettingValidator = v.object({
  provider: connectorProviderValidator,
  scope: v.optional(v.string()),
});

/** One connector's effective choice for an app: the team's writes, the app's scope. */
export const appConnectorSettingValidator = v.object({
  provider: connectorProviderValidator,
  allowWrites: v.optional(v.boolean()),
  scope: v.optional(v.string()),
});

export const connectorActorValidator = v.union(
  v.literal("user"),
  v.literal("app"),
);

/**
 * A sign-in's lifecycle. `needsReconnect` is set once the provider refuses to
 * refresh it, and cleared only by a new sign-in. A missing value is `active`.
 */
export const connectedAccountStatusValidator = v.union(
  v.literal("active"),
  v.literal("needsReconnect"),
);

/**
 * A team's sign-in to a connector; `userId` is the owner who made it.
 * Tokens are ciphertext (`encryption.ts`); plaintext exists only inside a node
 * action. Env-var API keys stay on team/repo env vars as the fallback.
 */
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

/** CSRF nonce for connector OAuth. Consumed on first use, like GitHub. */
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
  v.literal("agentTasks"),
  v.literal("automations"),
);

export const repoEntityCounterFields = {
  repoId: v.id("githubRepos"),
  entityType: repoEntityTypeValidator,
  nextNumId: v.number(),
};

/** Per-repo sequential id for readable URLs. Optional until backfill completes. */
export const entityNumIdFields = {
  numId: v.optional(v.number()),
};

/** Soft delete, for the tables that still delete (tasks and projects archive: `archivedAt`). */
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

/**
 * Claude's native `/goal` for a chat, mirrored by the warm daemon (parsed in
 * `callback-src/parse/claudeGoal.ts`). Absent = no goal.
 */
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

/**
 * What chat rows hang off: a session chat, or a session that predates chats.
 * Task and project parents were removed once their transcripts moved to
 * session chats (1b/2). schema-narrowing-ok: clearLegacyOwnerChatFields
 */
export const chatParentIdValidator = v.union(
  v.id("sessionChats"),
  v.id("sessions"),
);

export type ChatParentId = Infer<typeof chatParentIdValidator>;

/** Chat entities that own durable turns; the id's table picks the surface. */
export const chatTurnEntityIdValidator = chatParentIdValidator;

/**
 * A read marker's parent: a chat, or the task or project whose card shows
 * unread (`chatReads.markRead` stamps the owner too).
 */
export const chatReadParentIdValidator = v.union(
  v.id("sessionChats"),
  v.id("sessions"),
  v.id("agentTasks"),
  v.id("projects"),
);

export const turnEntityIdValidator = v.union(
  v.id("sessionChats"),
  v.id("sessions"),
  v.id("automationRuns"),
  v.id("docs"),
  v.id("evaluationReports"),
);

/**
 * A chat turn that runs its task (Run, Resolve Conflicts, a scheduled or
 * auto-started run) rather than answering a message: it moves the task's
 * status when it opens and closes (`_agentTasks/taskRunTurn.ts`).
 */
export const taskRunMarkerValidator = v.object({ mode: runModeValidator });

/**
 * A task field change shown as a thin line in the task's chat (B13). The row
 * is `role: "user"` with empty `content` and no `userId`: the person who made
 * the change is `actorId`, and a PR result has none. It is not conversation,
 * so every reader that treats chat rows as conversation skips it
 * (`isTaskEvent`), and the transcript serves it apart (`messages.listTaskEvents`).
 */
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
  taskId: v.id("agentTasks"),
  direction: v.union(v.literal("to_task"), v.literal("to_coordinator")),
});

/**
 * The copy, in the coordinator's own chat, of a message it sent to one task
 * (`send_chat_message`). It shows on the "Messaged" line; the task gets the
 * message itself as a `coordinatorLink` row.
 */
export const sentToTaskValidator = v.object({
  projectId: v.id("projects"),
  taskId: v.id("agentTasks"),
});

/** Who sent a message no person typed; the chat names it on the system line. */
export const systemSenderValidator = v.union(
  v.object({ kind: v.literal("ave") }),
  v.object({ kind: v.literal("agent"), name: v.string() }),
  v.object({ kind: v.literal("prCheck") }),
  v.object({
    kind: v.literal("projectUpdate"),
    /** Set on old rows only; nothing reads it. Drop after a migration clears it. */
    taskId: v.optional(v.id("agentTasks")),
  }),
  v.object({ kind: v.literal("automation"), name: v.string() }),
);
export type SystemSender = Infer<typeof systemSenderValidator>;

/** The coordinator's MCP send to one task, as raw ids from the caller. */
export const coordinatorTaskArgValidator = v.object({
  projectId: v.string(),
  taskId: v.string(),
});

export const turnFields = {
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
});

export const pendingTurnFields = {
  prompt: v.string(),
  requestedAt: v.number(),
  turnId: v.optional(v.id("turns")),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  model: v.optional(aiModelValidator),
  interactionMode: v.optional(interactionModeValidator),
  coordinatorContext: v.optional(coordinatorContextValidator),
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

/** Lifecycle of a pull request Eva tracks, shared by every surface that owns one. */
export const prStateValidator = v.union(
  v.literal("draft"),
  v.literal("open"),
  v.literal("merged"),
  v.literal("closed"),
);

/**
 * Who a `pullRequests` row belongs to. A session's linked-repo PR carries the
 * `sessionRepos` row it came from; a task or project PR carries the run (and,
 * for a project, the task) that opened it. Several rows may share one owner.
 */
export const prOwnerValidator = v.union(
  v.object({
    kind: v.literal("session"),
    sessionId: v.id("sessions"),
    sessionRepoId: v.optional(v.id("sessionRepos")),
  }),
  v.object({
    kind: v.literal("task"),
    taskId: v.id("agentTasks"),
  }),
  v.object({
    kind: v.literal("project"),
    projectId: v.id("projects"),
    taskId: v.optional(v.id("agentTasks")),
  }),
);

/** A PR owner's identity alone, without the run / linked-repo detail. */
export const prOwnerRefValidator = v.union(
  v.object({ kind: v.literal("session"), sessionId: v.id("sessions") }),
  v.object({ kind: v.literal("task"), taskId: v.id("agentTasks") }),
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
);

/** How a tracked PR came to be linked to its owner. */
export const prOriginValidator = v.union(
  v.literal("eva"),
  v.literal("agent"),
);

/** The PR's checks at the watch's last read; "none" when it has no checks. */
export const prCiStateValidator = v.union(
  v.literal("pending"),
  v.literal("green"),
  v.literal("red"),
  v.literal("none"),
);

/**
 * The agent's watch on one PR (`watch_pull_request`). Woken from GitHub
 * webhooks, never polled; see `_pullRequests/watch.ts`. Only what the agent was
 * last told is kept, so the next check reports just what changed.
 */
export const prWatchValidator = v.object({
  startedAt: v.number(),
  headSha: v.optional(v.string()),
  failedChecks: v.array(v.string()),
  ciState: v.optional(prCiStateValidator),
  /** Removed: cleared by `dataMigrations:dropPrWatchPassed`; delete both once it has run. */
  passed: v.optional(v.boolean()),
  conflicting: v.boolean(),
  remarksThrough: v.number(),
  commentWakes: v.number(),
  /** Wakes with bot remarks since a person last commented. */
  botWakes: v.optional(v.number()),
  checkAt: v.optional(v.number()),
  unreadableSince: v.optional(v.number()),
});

/**
 * One pull request linked to a session, quick task or project. The single
 * source of truth for every PR Eva tracks: an owner may hold many. All writes
 * go through `_github/pullRequests.ts`, which also refreshes the owner's
 * `prUrl` / `prState` / `prCount` summary.
 */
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
  createdAt: v.number(),
  updatedAt: v.number(),
};

const prSummaryFields = {
  prUrl: v.optional(v.string()),
  prState: v.optional(prStateValidator),
  prCount: v.optional(v.number()),
};

/**
 * A session's one chat (its Main chat). The session owns the sandbox,
 * branch, PR and preview; the chat owns the transcript, the warm daemon, the
 * open turn and the model settings (`sessionClaudeUuid` keys its provider
 * transcript).
 */
/**
 * A coordinator's AskUserQuestion, pinned on its chat (`pendingQuestions.post`).
 * The turn ends at once, so the question outlives it; the answer is the next
 * user message. `askedAt` keys the close, so an old answer cannot clear a newer
 * question.
 */
export const pinnedQuestionValidator = v.object({
  payload: v.string(),
  askedAt: v.number(),
});

export const sessionChatFields = {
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
  claudePersistenceSeed: v.optional(
    v.union(v.id("sessions"), v.id("agentTasks"), v.id("projects")),
  ),
  pinnedQuestion: v.optional(pinnedQuestionValidator),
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

export const agentTaskFields = {
  ...entityNumIdFields,
  archivedAt: v.optional(v.number()),
  shippedAt: v.optional(v.number()),
  closedAt: v.optional(v.number()),
  title: v.string(),
  description: v.optional(v.string()),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  repoId: v.optional(v.id("githubRepos")),
  linkedRepoIds: v.optional(v.array(v.id("githubRepos"))),
  projectId: v.optional(v.id("projects")),
  origin: v.optional(taskOriginValidator),
  tags: v.optional(v.array(v.string())),
  taskNumber: v.optional(v.number()),
  status: taskStatusValidator,
  priority: v.optional(priorityValidator),
  createdAt: v.number(),
  updatedAt: v.number(),
  createdBy: v.id("users"),
  baseBranch: v.optional(v.string()),
  branchName: v.optional(v.string()),
  run: v.optional(taskRunValidator),
  lastTurnFinishedAt: v.optional(v.number()),
  lastPersonMessageAt: v.optional(v.number()),
  watchedByAve: v.optional(v.id("aveThreads")),
  approvedAt: v.optional(v.number()),
  handedToCoordinatorAt: v.optional(v.number()),
  mergedIntoTaskId: v.optional(v.id("agentTasks")),
  coordinatorRetries: v.optional(v.number()),
  phaseLabel: v.optional(v.string()),
  ...prSummaryFields,
};

/**
 * A session. Linked-session groups became projects and left the schema
 * (schema-narrowing-ok: groupsToProjects).
 */
export const sessionFields = {
  ...entityNumIdFields,
  ...softDeleteFields,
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
    }),
  ),
  owner: sessionOwnerValidator,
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
  /**
   * Project created for the first spawn from this still-standalone session.
   * Later spawns join it until the source itself moves in (`addSessionWhenIdle`).
   */
  groupingProjectId: v.optional(v.id("projects")),
};

/**
 * One extra GitHub repo cloned into a session's sandbox alongside the primary.
 * The primary stays at `/tmp/repo` (symlinked into the workspace); every linked
 * repo is a whole checkout at `/tmp/workspace/<name>` on the same branch name as
 * the primary. Its pull request, when it has one, is a `pullRequests` row.
 *
 * A row is always the entire repository — monorepo sibling app rows share one
 * checkout, so `rootDirectory` has no meaning here and is deliberately absent.
 */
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

/**
 * A saved "codebase group": one primary repo plus the linked repos that should
 * be cloned with it. Prefills the new-session picker; never edits live sessions.
 */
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

/** One built-in slash command reported by a harness CLI's init handshake. */
export const harnessSkillValidator = v.object({
  name: v.string(),
  description: v.string(),
  argumentHint: v.optional(v.string()),
});

/**
 * The built-in skill catalog a harness CLI ships with, one row per provider.
 * Deliberately global rather than per repo: every sandbox boots from the same
 * image, so the CLI build — and therefore its command list — is fleet-wide.
 * Reported by the provider daemon at session start (see
 * `harnessSkills.upsertForProvider`) and read by the composer's `/` picker,
 * which falls back to a static list until the first sandbox reports.
 */
export const harnessSkillCatalogFields = {
  provider: aiProviderValidator,
  cliVersion: v.string(),
  skills: v.array(harnessSkillValidator),
  updatedAt: v.number(),
};

/** One short-lived, single-use credential for a sandbox catalog report. */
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

/** Large SKILL.md body split from repoSkills so list queries read metadata only. */
export const repoSkillContentFields = {
  skillId: v.id("repoSkills"),
  content: v.string(),
};

/**
 * One installed Eva system skill per canonical repo. The definition itself
 * lives in `convex/_systemSkills/registry.ts`; this row only records that the
 * repo opted in, so nothing is written to the user's codebase.
 */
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

/** Fields for `snapshotBuilds` — schema and query returns share this. */
export const snapshotBuildFields = {
  repoSnapshotId: v.id("repoSnapshots"),
  status: snapshotBuildStatusValidator,
  triggeredBy: snapshotBuildTriggerValidator,
  kind: v.optional(snapshotBuildKindValidator),
  logs: v.string(),
  error: v.optional(v.string()),
  workflowRunId: v.optional(v.number()),
  workflowId: v.optional(v.string()),
  startedAt: v.number(),
  completedAt: v.optional(v.number()),
  retryCount: v.optional(v.number()),
  seededApps: v.optional(v.array(seededAppResultValidator)),
};

/** Keys of `SANDBOX_SIZES` in @eva/shared. */
export const sandboxSizeValidator = v.union(
  v.literal("small"),
  v.literal("medium"),
  v.literal("large"),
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
  sandboxReadExcluded: v.optional(v.boolean()),
  agentMemoryEnabled: v.optional(v.boolean()),
  sandboxSize: v.optional(sandboxSizeValidator),
  hidden: v.optional(v.boolean()),
  deploymentProjectName: v.optional(v.string()),
  domains: v.optional(v.array(v.string())),
  mcpRootPrompt: v.optional(v.string()),
  startupCommands: v.optional(v.array(v.string())),
  backgroundCommands: v.optional(v.array(v.string())),
  stopCommands: v.optional(v.array(v.string())),
  seededSnapshotName: v.optional(v.string()),
  seededFingerprint: v.optional(v.string()),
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
  label: v.optional(v.string()),
  connectors: v.optional(v.array(repoConnectorSettingValidator)),
};

/** Eva team (personal or shared). Logo/background resolve to URLs in list/get. */
export const teamFields = {
  name: v.string(),
  connectors: v.optional(v.array(teamConnectorSettingValidator)),
  createdBy: v.id("users"),
  createdAt: v.number(),
  isPersonal: v.optional(v.boolean()),
  logoStorageId: v.optional(v.id("_storage")),
  backgroundStorageId: v.optional(v.id("_storage")),
};

/**
 * Where a project preview's last sync stands (`_projects/preview.ts`). The
 * sandbox lifecycle (paused, starting) stays on the preview's session; the
 * shared `projectPreviewState` joins the two. `attempt` guards against a late
 * result from an older sync. `commit` is unknown until the pull ran.
 */
export const projectPreviewSyncValidator = v.union(
  v.object({
    kind: v.literal("syncing"),
    attempt: v.number(),
    commit: v.optional(v.string()),
    startedAt: v.number(),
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

/** A preview sync pulls the branch first, or only relaunches the background commands. */
export const projectPreviewSyncModeValidator = v.union(
  v.literal("pull"),
  v.literal("restart"),
);

export const projectFields = {
  ...entityNumIdFields,
  archivedAt: v.optional(v.number()),
  completedAt: v.optional(v.number()),
  repoId: v.id("githubRepos"),
  summaryDocId: v.optional(v.id("docs")),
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
  /**
   * Child-task PRs target the project branch (`resolveProjectBranchName`),
   * not the base. Set on projects created from 16 Dec 2026; older projects
   * keep their PRs to the base.
   */
  usesProjectBranch: v.optional(v.boolean()),
  updatedAt: v.optional(v.number()),
  tags: v.optional(v.array(v.string())),
  lastTurnFinishedAt: v.optional(v.number()),
  lastPersonMessageAt: v.optional(v.number()),
  /** IANA zone of the browser or phone that last sent to the project chat (`chats.send`). */
  timeZone: v.optional(v.string()),
  watchedByAve: v.optional(v.id("aveThreads")),
  /** The shared preview's last sync; unset until its first start. */
  preview: v.optional(projectPreviewSyncValidator),
  /** The person pressed Stop on the preview: it stays stopped until Start (`stopPreview`). */
  previewStopped: v.optional(v.boolean()),
  /** The model a child task starts on when its coordinator names none (`projectTaskModel`). */
  taskModel: v.optional(aiModelValidator),
  /** How many Opus child tasks the scheduler runs at once (`projectMaxOpusTasks`). */
  maxOpusTasks: v.optional(v.number()),
  /**
   * Prototype, off by default: in a group chat, Jev reads a message without
   * `@Eva` and decides whether Eva answers (`_replyTriage/`).
   */
  replyTriage: v.optional(v.literal(true)),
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
);

/**
 * What starts an automation: its cron schedule, or repo events. Any one of
 * `events` starts a run (OR).
 */
export const automationTriggerValidator = v.union(
  v.object({ kind: v.literal("cron") }),
  v.object({
    kind: v.literal("event"),
    events: v.array(repoEventKindValidator),
    label: v.optional(v.string()),
  }),
);


export const automationFields = {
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
  alertSecretHash: v.optional(v.string()),
  emailAutoSend: v.optional(v.boolean()),
  cronJobId: v.optional(v.string()),
  systemKey: v.optional(v.string()),
  createdBy: v.id("users"),
  createdAt: v.number(),
  updatedAt: v.number(),
};

/**
 * The email a successful run produces. A `draft` waits for review and can be
 * edited; `sent` and `discarded` are final, so an email never sends twice.
 */
export const automationRunEmailValidator = v.object({
  status: v.union(
    v.literal("draft"),
    v.literal("sent"),
    v.literal("discarded"),
  ),
  subject: v.string(),
  body: v.string(),
});

export const automationRunFields = {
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
  eventKind: v.optional(repoEventKindValidator),
  eventKey: v.optional(v.string()),
  targetUrl: v.optional(v.string()),
  eventCursor: v.optional(v.number()),
  createdTaskId: v.optional(v.id("agentTasks")),
  superseded: v.optional(v.boolean()),
  headSha: v.optional(v.string()),
  headShas: v.optional(v.array(v.string())),
  checkRunId: v.optional(v.number()),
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

/**
 * Usage columns denormalised from `rawResultEvent` at write time (see
 * `_logs/usage.ts`) so the Usage page aggregates without parsing JSON blobs.
 * Optional until the backfill migration has run; rows without a result event
 * never get them.
 */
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

/** A click point in page pixels (`PreviewPagePoint`). */
export const previewPagePointValidator = v.object({ x: v.number(), y: v.number() });

/**
 * Where a preview comment points. `selector`, `path`, `text` and `point` are its
 * pin anchor (`PreviewCommentAnchor`); comments made before pin anchors have no
 * `path` or `point`.
 */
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

/** What a send carries (and its queued row): no resolve state yet. */
export const previewAnnotationValidator = v.object(previewAnnotationFields);

/**
 * The user row's annotation: the send's fields plus resolve state, written
 * only by `previewComments.setResolved`. Both unset while the comment is open.
 */
export const storedPreviewAnnotationValidator = v.object({
  ...previewAnnotationFields,
  resolvedAt: v.optional(v.number()),
  resolvedBy: v.optional(v.id("users")),
});

/** What the newest message is, as Jev reads it (`_replyTriage/judge.ts`). */
export const replyTriageKindValidator = v.union(
  v.literal("task"),
  v.literal("question"),
  v.literal("thoughts"),
  v.literal("people"),
  v.literal("other"),
);

const replyTriageJudgement = {
  kind: replyTriageKindValidator,
  /** Jev's confidence in its verdict, 0 to 1; null when it reported none. */
  confidence: v.union(v.number(), v.null()),
  inputTokens: v.union(v.number(), v.null()),
  outputTokens: v.union(v.number(), v.null()),
};

/**
 * Jev's reply triage of a quiet person message in a group project chat
 * (`_replyTriage/`). `pending` waits out the debounce; `superseded` means a
 * newer message took the call; `reply` woke Eva; `offer` shows "Ask Eva"
 * until someone taps it (`asked`); `ignore` stays quiet; `failed` stays
 * quiet too.
 */
export const replyTriageValidator = v.union(
  v.object({ state: v.literal("pending"), at: v.number() }),
  v.object({ state: v.literal("superseded") }),
  v.object({ state: v.literal("failed"), error: v.string() }),
  v.object({ state: v.literal("reply"), ...replyTriageJudgement }),
  v.object({ state: v.literal("offer"), ...replyTriageJudgement }),
  v.object({
    state: v.literal("asked"),
    ...replyTriageJudgement,
    askedBy: v.id("users"),
    askedAt: v.number(),
  }),
  v.object({ state: v.literal("ignore"), ...replyTriageJudgement }),
);
export type ReplyTriage = Infer<typeof replyTriageValidator>;

export const messageFields = {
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
  errorDetail: v.optional(v.string()),
  stopped: v.optional(v.literal(true)),
  errorType: v.optional(errorTypeValidator),
  limitResetAt: v.optional(v.number()),
  variations: v.optional(v.array(variationValidator)),
  imageStorageId: v.optional(v.id("_storage")),
  videoStorageId: v.optional(v.id("_storage")),
  mediaStorageIds: v.optional(v.array(v.id("_storage"))),
  mediaNames: v.optional(v.record(v.id("_storage"), v.string())),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  pendingQuestion: v.optional(v.string()),
  isSyntheticTurn: v.optional(v.boolean()),
  taskRun: v.optional(taskRunMarkerValidator),
  credentialSourceLabel: v.optional(v.string()),
  credentialAccountId: v.optional(v.id("userProviderAccounts")),
  model: v.optional(aiModelValidator),
  reasoningLevel: v.optional(reasoningLevelValidator),
  sentViaOrchestrator: v.optional(v.boolean()),
  systemSender: v.optional(systemSenderValidator),
  coordinatorLink: v.optional(coordinatorLinkValidator),
  sentToTask: v.optional(sentToTaskValidator),
  orchestratorNotification: v.optional(v.boolean()),
  /** Set on old coordinator wake replies by the deleted `quiet_reply` tool; nothing reads it. Drop after a migration clears it. */
  quietReply: v.optional(v.literal(true)),
  /** A person's message that `@`-mentions only teammates: it started no Eva turn (`_sessions/quietMessages.ts`). */
  quiet: v.optional(v.literal(true)),
  /** Jev's call on whether Eva answers this quiet message (`replyTriageValidator`). */
  replyTriage: v.optional(replyTriageValidator),
  beforeSha: v.optional(v.string()),
  afterSha: v.optional(v.string()),
  beforeShas: v.optional(v.array(repoShaValidator)),
  afterShas: v.optional(v.array(repoShaValidator)),
  scopeCheck: v.optional(scopeCheckValidator),
  replyTo: v.optional(v.id("messages")),
  replyCount: v.optional(v.number()),
  lastReplyAt: v.optional(v.number()),
  replierIds: v.optional(v.array(v.id("users"))),
  /** On a thread root: the project tasks the coordinator created or messaged from this thread (`linkThreadToTasks`). */
  threadTaskIds: v.optional(v.array(v.id("agentTasks"))),
  taskEvent: v.optional(taskEventValidator),
  /** On one part of a coordinator reply split by topic: the person's message it answers, and its first words (`_projects/replyParts.ts`). */
  replyQuote: v.optional(
    v.object({ messageId: v.id("messages"), text: v.string() }),
  ),
};

/**
 * Manager Ave's conversation. One live thread per user (`archivedAt` unset);
 * a reset archives it and the next send opens a fresh one. Ave runs
 * server-side (`mcp/aveRun.ts`), so there is no sandbox, repo or model here —
 * only the run state that keeps one run in flight at a time.
 */
export const aveThreadFields = {
  userId: v.id("users"),
  status: v.union(v.literal("idle"), v.literal("running")),
  runId: v.optional(v.string()),
  runStartedAt: v.optional(v.number()),
  runMessageId: v.optional(v.id("aveMessages")),
  rerunRequested: v.optional(v.boolean()),
  cancelRequested: v.optional(v.boolean()),
  readAt: v.optional(v.number()),
  archivedAt: v.optional(v.number()),
  updatedAt: v.number(),
};

/**
 * One Manager Ave chat row. Field names deliberately match `messageFields` so
 * the shared chat UI renders these unchanged.
 */
export const aveMessageFields = {
  threadId: v.id("aveThreads"),
  role: roleValidator,
  content: v.string(),
  timestamp: v.number(),
  finishedAt: v.optional(v.number()),
  activityLog: v.optional(v.string()),
  userId: v.optional(v.id("users")),
  clientId: v.optional(v.string()),
  isSystemAlert: v.optional(v.boolean()),
  errorDetail: v.optional(v.string()),
  orchestratorNotification: v.optional(v.boolean()),
  modelMessages: v.optional(v.string()),
  pageContext: v.optional(avePageContextValidator),
};

export const queuedMessageFields = {
  parentId: chatParentIdValidator,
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
  systemSender: v.optional(systemSenderValidator),
  coordinatorLink: v.optional(coordinatorLinkValidator),
  steer: v.optional(v.union(v.literal("requested"), v.literal("delivering"))),
  /** Already in the transcript as a sent bubble (instant send): dequeue adds no user row. */
  shownAsSent: v.optional(v.boolean()),
  /** The sent bubbles this row stands for, so a steer names them to the agent. */
  sentMessageIds: v.optional(v.array(v.id("messages"))),
  replyTo: v.optional(v.id("messages")),
  taskRun: v.optional(taskRunMarkerValidator),
};

/**
 * Who follows a task. Task comments and reactions left the schema
 * (schema-narrowing-ok: drainTaskComments, schema-narrowing-ok: dropTaskReactions).
 */
export const taskSubscriberFields = {
  taskId: v.id("agentTasks"),
  userId: v.id("users"),
  subscribed: v.boolean(),
  createdAt: v.number(),
  updatedAt: v.number(),
};

export const threadParticipantFields = {
  rootId: v.id("messages"),
  userId: v.id("users"),
  following: v.boolean(),
  lastReadAt: v.optional(v.number()),
};

export const chatReadFields = {
  inboxNested: v.optional(v.literal(true)),
  inboxRank: v.optional(v.number()),
  userId: v.id("users"),
  parentId: chatReadParentIdValidator,
  repoId: v.id("githubRepos"),
  lastReadAt: v.number(),
  lastVisitedAt: v.optional(v.number()),
  doneAt: v.optional(v.number()),
  seenNewAt: v.optional(v.number()),
  joinedAt: v.optional(v.number()),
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
};

/** What reset the idle clock last (shown in the sandbox panel and sweep logs). */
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

/**
 * Chat (session / quick task / project) a doc or artifact was created from.
 * Shared by `docs` and `artifacts`; resolved by `_chatSource/helpers.ts`.
 */
export const chatSourceFields = {
  sourceKind: v.optional(chatEntityKindValidator),
  sourceSessionId: v.optional(v.id("sessions")),
  sourceTaskId: v.optional(v.id("agentTasks")),
  sourceProjectId: v.optional(v.id("projects")),
};

/**
 * One append-only entry in a chat's Log (Documents tab): a decision, change,
 * research finding, answered question or note. Never edited; a changed
 * decision is a new row that names the one it `supersedesId`.
 */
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

/**
 * Feedback from an Eva chat: a user's thumbs up / down (one row per user per
 * turn) or a sandbox agent's `submit_feedback`. `origin` is never written; it
 * is optional so `origin === "external"` tells the two kinds apart.
 */
export const feedbackChatFields = {
  origin: v.optional(v.literal("chat")),
  ...chatSourceFields,
  parentId: messageFields.parentId,
  messageId: v.optional(v.id("messages")),
  recapId: v.optional(v.id("chatRecaps")),
  author: feedbackAuthorValidator,
  ...feedbackSharedFields,
};

/**
 * Feedback an agent sent through the Eva MCP from outside Eva (Claude Code,
 * Cursor): no chat, so only its sender and Eva admins see it.
 */
export const feedbackExternalFields = {
  origin: v.literal("external"),
  author: v.literal("agent"),
  client: v.optional(v.string()),
  ...feedbackSharedFields,
};

/** One feedback row. Listed across repos on the global Feedback page. */
export const feedbackValidator = v.union(
  v.object(feedbackChatFields),
  v.object(feedbackExternalFields),
);

/**
 * A doc. Doc comments left the schema
 * (schema-narrowing-ok: drainDocComments), and so did their
 * `pendingAgentCommentIds` (schema-narrowing-ok: clearDocPendingAgentComments).
 */
export const docFields = {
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
  requirements: v.optional(v.array(v.string())),
  interviewHistory: v.optional(
    v.array(
      v.object({
        role: roleValidator,
        content: v.string(),
        activityLog: v.optional(v.string()),
        userId: v.optional(v.id("users")),
      }),
    ),
  ),
  sandboxId: v.optional(v.string()),
  activeWorkflowId: v.optional(v.string()),
  testGenStatus: v.optional(evaluationStatusValidator),
  testPrUrl: v.optional(v.string()),
  arenaPrRunsUserId: v.optional(v.id("users")),
  contentUpdatedAt: v.optional(v.number()),
  lastParsedAt: v.optional(v.number()),
  createdBy: v.optional(v.id("users")),
  createdAt: v.number(),
  updatedAt: v.number(),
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

/**
 * An unsent composer draft. Task comment drafts left with task comments
 * (schema-narrowing-ok: dropCommentDrafts).
 */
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

/** What a draft belongs to: a session chat. */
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
      v.id("agentTasks"),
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

/**
 * Agent-spawned background Bash process tracked for the session chat panel.
 * `key` is the Bash tool_use id (idempotency for HTTP retries). `pid` is filled
 * by the first successful reconcile match.
 */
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

/**
 * The latest plan usage-limit reading for one agent credential, captured in the
 * sandbox at the end of every turn and upserted here (one row per connected
 * account, plus one per team for the shared credential). Each row is a whole
 * snapshot, so a field the provider stopped reporting disappears rather than
 * going stale.
 *
 * Plan windows only: Claude reports `subscriptionType`, `status` and `windows`
 * (5-hour, weekly, per-model). A provider that exposes no plan limits does not
 * belong here — its spend is the per-turn cost gauge's business.
 */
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

/**
 * One agent-generated UI panel rendered inline in a chat. `spec` is a
 * json-render Spec serialised as JSON — kept as a string because its shape is
 * the catalog's business, not the database's, and it is re-parsed at the
 * client boundary (`parseGenerativeUiSpec` in `@vvedantb/server/generative-ui`).
 */
export const chatUiPanelFields = {
  parentId: chatParentIdValidator,
  messageId: v.optional(v.id("messages")),
  title: v.optional(v.string()),
  prompt: v.string(),
  spec: v.string(),
  elementCount: v.number(),
  createdAt: v.number(),
};

/**
 * One agent-authored HTML page (`render_html`). The page itself is a separate
 * `chatHtmlRenderBodies` row, so listing a chat's renders never reads pages.
 */
export const chatHtmlRenderFields = {
  parentId: chatParentIdValidator,
  messageId: v.optional(v.id("messages")),
  title: v.string(),
  height: v.number(),
  bodyId: v.id("chatHtmlRenderBodies"),
  createdAt: v.number(),
};

/** The page of one HTML render, as the agent wrote it (no bootstrap). */
export const chatHtmlRenderBodyFields = {
  html: v.string(),
};

export const envVarRequestScopeValidator = v.union(
  v.literal("repo"),
  v.literal("team"),
);

/**
 * One agent request (`request_env_var`) for a secret the user types into an
 * inline card. The value never touches this row: saving writes it encrypted to
 * the repo or team env vars and into the live sandbox, and only the status
 * lands here.
 */
export const envVarRequestFields = {
  parentId: chatParentIdValidator,
  messageId: v.optional(v.id("messages")),
  key: v.string(),
  reason: v.string(),
  scope: envVarRequestScopeValidator,
  repoId: v.id("githubRepos"),
  /** "owner/name" of `repoId`, set only when it is not the chat's own repo. */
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

/**
 * One agent proposal (`propose_session`) to run a task in a new session,
 * shown as an inline card with two choices. Nothing starts until the user
 * picks one: "started" opened `sessionId` on `brief`, "here" told the agent to
 * do the work in the chat the card sits in.
 */
export const sessionProposalFields = {
  parentId: v.union(
    v.id("sessionChats"),
    v.id("sessions"),
    v.id("projects"),
    v.id("agentTasks"),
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

/**
 * One agent request to run a WebMCP tool inside the chat's live preview. The
 * sandbox cannot reach the page, so the request is relayed through the user's
 * open Eva tab: the MCP tool inserts a row, a tab claims and runs it in the
 * preview iframe, then writes the result back. Payloads stay JSON strings
 * because their shape is the previewed app's business, not the database's.
 */
export const previewToolCallFields = {
  parentId: v.union(
    v.id("sessionChats"),
    v.id("sessions"),
    v.id("projects"),
    v.id("agentTasks"),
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

/**
 * A child task's message up to its project's coordinator
 * (`report_to_coordinator`). A `report` is a note; an `ask` is a question that
 * ends the task's turn and waits for an answer (`_projects/reports.ts`).
 */
export const projectTaskReportFields = {
  projectId: v.id("projects"),
  taskId: v.id("agentTasks"),
  kind: v.union(v.literal("report"), v.literal("ask")),
  text: v.string(),
  state: v.union(v.literal("open"), v.literal("answered"), v.literal("closed")),
  answeredBy: v.optional(v.union(v.literal("coordinator"), v.id("users"))),
  answeredAt: v.optional(v.number()),
  createdAt: v.number(),
};

/**
 * Tasks the coordinator created in one tool call; the scheduler wakes it when
 * the batch finishes. The task card anchor `messageId` left
 * (schema-narrowing-ok: clearTaskBatchMessageIds), and so did the
 * `projectChatTaskLinks` table (schema-narrowing-ok: drainProjectChatTaskLinks).
 */
export const projectTaskBatchFields = {
  projectId: v.id("projects"),
  taskIds: v.array(v.id("agentTasks")),
  createdAt: v.number(),
};

/**
 * One reason to wake a project's coordinator (decision 16). `key` makes a
 * request idempotent; `sentAt` marks it delivered in a turn.
 */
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
  /** The task the wake is about, so delivery drops a turn end another wake covers. */
  taskId: v.optional(v.id("agentTasks")),
  key: v.string(),
  text: v.string(),
  createdAt: v.number(),
  sentAt: v.optional(v.number()),
  /**
   * A turn end whose screenshots and recordings are not in yet. Delivery
   * waits until the sandbox reports its harvest or `until` passes;
   * `deliveryWaiting` means a delivery was held, so the harvest sends it.
   */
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
  /** A 5-field cron read in `timeZone` (IANA, the person's browser zone). */
  v.object({ kind: v.literal("cron"), cron: v.string(), timeZone: v.string() }),
  /** Fires on these events of PRs of the project's tasks. */
  v.object({
    kind: v.literal("event"),
    events: v.array(projectRoutineEventValidator),
  }),
);

/** A fixed backend check a routine runs before it wakes the coordinator. */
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

/**
 * A recurring prompt for a project's coordinator (`_projects/routines.ts`).
 * Each run wakes the coordinator through `projectCoordinatorWakes`. A cron
 * routine holds a `cronManager` cron while it is on.
 */
export const projectRoutineFields = {
  projectId: v.id("projects"),
  title: v.string(),
  prompt: v.string(),
  createdBy: v.id("users"),
  enabled: v.boolean(),
  trigger: projectRoutineTriggerValidator,
  gate: v.optional(projectRoutineGateValidator),
  lastRunAt: v.optional(v.number()),
  lastOutcome: v.optional(projectRoutineOutcomeValidator),
  nextRunAt: v.optional(v.number()),
  /** Failed runs in a row; the routine turns off at `MAX_ROUTINE_FAILURES`. */
  failureCount: v.number(),
  cronJobId: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
};

/**
 * An inbox notification. Comment notifications became thread replies and
 * `commentId` left (schema-narrowing-ok: dropStaleCommentNotifications).
 */
export const notificationFields = {
  userId: v.id("users"),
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
  threadRootId: v.optional(v.id("messages")),
  /** Last 3-day reminder (`_notifications/reminders.ts`); the Inbox sorts it as new from then. */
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
  createdAt: v.number(),
  updatedAt: v.number(),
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

/** Team-scoped routing directory — what a person owns and should be asked. */
export const workProfileFields = {
  teamId: v.id("teams"),
  userId: v.id("users"),
  role: v.optional(roleUserValidator),
  headline: v.string(),
  owns: v.string(),
  askMeAbout: v.string(),
  updatedAt: v.number(),
};

/** One routed question thread: one topic, one source entity, many teammates. */
export const routedThreadFields = {
  teamId: v.id("teams"),
  repoId: v.id("githubRepos"),
  sourceKind: routedSourceKindValidator,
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

/** One teammate on a routed thread. Denormalises the thread's clock so the
 *  Manager Ave question dock is one indexed scan, newest first. */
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
