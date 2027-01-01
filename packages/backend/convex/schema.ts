import { backgroundAgentEntryValidator, chatSourceFields, docListItemFields, projectRunMeterFields } from "./_validators/tableFields";
import { defineSchema, defineTable } from "convex/server";
import { preparedContentsFields } from "./_repoSnapshots/contents";
import { v } from "convex/values";
import {
  webhookEventStatusValidator,
  commentWorkStageValidator,
  messageFields,
  aveThreadFields,
  automationFields,
  automationRunFields,
  changelogVoteFields,
  pullRequestFields,
  prReviewFields,
  sessionFields,
  sessionRepoFields,
  repoGroupFields,
  githubRepoFields,
  teamFields,
  projectFields,
  queuedMessageFields,
  threadParticipantFields,
  chatReadFields,
  standupReadFields,
  chatRecapFields,
  repoSkillFields,
  repoSkillContentFields,
  repoSystemSkillFields,
  harnessSkillCatalogFields,
  harnessSkillReportTokenFields,
  sandboxGitCredentialsFields,
  appSettingsFields,
  sandboxActivityFields,
  userFields,
  userPresenceFields,
  userProviderAccountFields,
  githubUserTokenFields,
  githubOauthStateFields,
  connectedAccountFields,
  connectorOauthStateFields,
  docFields,
  chatLogEntryFields,
  feedbackValidator,
  docSubscriberFields,
  docVersionFields,
  docVersionDraftFields,
  draftFields,
  promptStashFields,
  evaluationReportFields,
  arenaScenarioFields,
  artifactFields,
  artifactStateFields,
  repoEntityCounterFields,
  appTabFields,
  backgroundProcessFields,
  snapshotBuildFields,
  sessionChatFields,
  turnFields,
  chatUiPanelFields,
  chatHtmlRenderFields,
  chatHtmlRenderBodyFields,
  envVarRequestFields,
  sessionProposalFields,
  previewToolCallFields,
  agentUsageLimitFields,
  logFields,
  logResultEventFields,
  workProfileFields,
  projectTaskReportFields,
  projectTaskBatchFields,
  projectEstimateFields,
  projectCoordinatorWakeFields,
  projectRoutineValidator,
  notificationFields,
  repoEnvVarFields,
  repoSnapshotFields,
  computerSnapshotFields,
  teamMemberFields,
  computerCommandFields,
  computerFields,
  removedComputerFields,
  teamEnvVarFields,
  routedThreadFields,
  routedParticipantFields,
  routedMessageFields,
} from "./validators";

const streamingChunks = v.array(
  v.object({ id: v.id("streamingActivityChunks"), hash: v.string() }),
);

const schema = defineSchema({
  performanceSamples: defineTable({
    source: v.union(v.literal("web"), v.literal("compact"), v.literal("android"), v.literal("ios"), v.literal("server")),
    samples: v.array(v.object({ name: v.string(), value: v.number() })),
  }),
  users: defineTable(userFields)
    .index("by_clerk_id", ["clerkId"])
    .index("by_clerk_and_expanded_steps", ["clerkId", "experimentalFlags.claudeStyleActivity"])
    .index("by_email", ["email"]),

  inboxScopes: defineTable({
    clerkId: v.string(),
    userId: v.id("users"),
    repoIds: v.array(v.id("githubRepos")),
    emails: v.array(v.object({
      id: v.id("automations"),
      repoId: v.id("githubRepos"),
      title: v.optional(v.string()),
      systemKey: v.optional(v.string()),
      href: v.optional(v.string()),
      failed: v.optional(v.literal(true)),
      at: v.number(),
    })),
  }).index("by_clerk", ["clerkId"]).index("by_user", ["userId"]),

  userPresence: defineTable(userPresenceFields).index("by_user", ["userId"]),

  artifacts: defineTable(artifactFields)
    .index("by_team", ["boundTeamId"])
    .index("by_uploader", ["uploadedBy"])
    .index("by_source_session", ["sourceSessionId"])
    .index("by_source_project", ["sourceProjectId"])
    .index("by_chat_parent", ["chatParentId"]),

  artifactState: defineTable(artifactStateFields).index(
    "by_artifact_owner_key",
    ["artifactId", "ownerId", "key"],
  ),

  projectSourceSessions: defineTable({
    projectId: v.id("projects"),
    docs: v.array(v.id("sessions")),
    artifacts: v.array(v.id("sessions")),
  }).index("by_project", ["projectId"]),
  projects: defineTable(projectFields)
    .searchIndex("search_title", { searchField: "title", filterFields: ["repoId"] })
    .index("by_repo", ["repoId"])
    .index("by_inbox_unindexed", ["inboxIndexed", "archivedAt", "repoId"])
    .index("by_repo_and_archived", ["repoId", "archivedAt"])
    .index("by_user", ["userId"])
    .index("by_repo_and_numId", ["repoId", "numId"]),

  pullRequests: defineTable(pullRequestFields)
    .index("by_pr_url", ["prUrl"])
    .index("by_session", ["owner.sessionId"])
    .index("by_session_primary", ["owner.sessionId", "primary", "createdAt"])
    .index("by_project", ["owner.projectId"])
    .index("by_repo_and_head_branch", ["repoId", "headBranch"])
    .index("by_repo_and_createdAt", ["repoId", "createdAt"])
    .index("by_repo_base_and_watch", [
      "repoId",
      "baseBranch",
      "watch.startedAt",
    ])
    .index("by_head_and_watch", ["headBranch", "watch.startedAt"]),

  prReviews: defineTable(prReviewFields)
    .index("by_pr_url", ["prUrl"])
    .index("by_repo", ["repoId"]),

  agentTaskRunSummaries: defineTable({
    sessionId: v.optional(v.id("sessions")),
    repoId: v.id("githubRepos"),
    lastRunStartedAt: v.optional(v.number()),
  })
    .index("by_session", ["sessionId"])
    .index("by_session_started", ["sessionId", "lastRunStartedAt"])
    .index("by_repo", ["repoId"]),

  taskRuns: defineTable({
    sessionId: v.optional(v.id("sessions")),
    repoId: v.id("githubRepos"),
    turnId: v.id("turns"),
    startedAt: v.number(),
    finishedAt: v.number(),
    succeeded: v.boolean(),
  })
    .index("by_turn", ["turnId"])
    .index("by_session", ["sessionId"])
    .index("by_repo_and_startedAt", ["repoId", "startedAt"])
    .index("by_repo_and_finishedAt", ["repoId", "finishedAt"]),

  githubRepos: defineTable(githubRepoFields)
    .index("by_computer_hidden", ["computerId", "hidden"])
    .index("by_github_id", ["githubId"])
    .index("by_installation", ["installationId"])
    .index("by_owner_and_name", ["owner", "name"])
    .index("by_team", ["teamId"])
    .index("by_connected_by", ["connectedBy"])
    .index("by_team_hidden", ["teamId", "hidden"])
    .index("by_connector_hidden", ["connectedBy", "hidden"]),

  threadParticipants: defineTable(threadParticipantFields)
    .index("by_root", ["rootId"])
    .index("by_user_and_root", ["userId", "rootId"]),

  chatReads: defineTable(chatReadFields)
    .index("by_user_parent", ["userId", "parentId"])
    .index("by_user_repo", ["userId", "repoId"]),
  standupReads: defineTable(standupReadFields).index("by_user_repo", [
    "userId",
    "repoId",
  ]),
  chatRecaps: defineTable(chatRecapFields).index("by_user_parent", [
    "userId",
    "parentId",
  ]),

  projectTaskReports: defineTable(projectTaskReportFields)
    .index("by_project_state_kind", ["projectId", "state", "kind"])
    .index("by_project", ["projectId"])
    .index("by_session_and_state", ["sessionId", "state"]),
  projectEstimates: defineTable(projectEstimateFields).index("by_project", [
    "projectId",
  ]),
  projectTaskBatches: defineTable(projectTaskBatchFields).index("by_project", [
    "projectId",
  ]),
  projectCoordinatorWakes: defineTable(projectCoordinatorWakeFields)
    .index("by_project_and_key", ["projectId", "key"])
    .index("by_project_and_sent", ["projectId", "sentAt"]),
  projectRoutines: defineTable(projectRoutineValidator)
    .index("by_project_and_enabled", ["projectId", "enabled"])
    .index("by_session_and_enabled", ["sessionId", "enabled"]),
  messageActivityLogs: defineTable({ log: v.string() }),

  messages: defineTable(messageFields)
    .index("by_parent", ["parentId"])
    .index("by_parent_and_role", ["parentId", "role"])
    .index("by_parent_and_reply_to", ["parentId", "replyTo"])
    .index("by_parent_reply_event", ["parentId", "replyTo", "taskEvent.field"])
    .index("by_reply_to", ["replyTo"])
    .index("by_answer", ["answerId"])
    .index("by_reply_quote", ["replyQuote.messageId"])
    .index("by_parent_and_last_reply_at", ["parentId", "lastReplyAt"])
    .index("by_parent_and_annotation_page", ["parentId", "annotation.pagePath"])
    .index("by_coordinator_session", ["coordinatorLink.sessionId", "timestamp"])
    .index("by_parent_and_task_event", ["parentId", "taskEvent.field"])
    .searchIndex("search_content", {
      searchField: "content",
      filterFields: ["parentId"],
    }),
  aveThreads: defineTable(aveThreadFields).index("by_user_and_archived", [
    "userId",
    "archivedAt",
  ]),
  queuedMessages: defineTable(queuedMessageFields)
    .index("by_task_session_mode", ["taskSessionId", "taskRun.mode"])
    .index("by_parent_and_created", ["parentId", "createdAt"])
    .index("by_parent_and_order", ["parentId", "order"])
    .index("by_parent_and_reply_to_and_order", ["parentId", "replyTo", "order"]),
  repoBoardCounts: defineTable({
    repoId: v.id("githubRepos"),
    todo: v.number(),
    in_progress: v.number(),
    done: v.number(),
    computerDone: v.number(),
  }).index("by_repo", ["repoId"]),
  repoTaskTags: defineTable({
    repoId: v.id("githubRepos"),
    counts: v.array(v.object({ tag: v.string(), uses: v.number() })),
  }).index("by_repo", ["repoId"]),
  projectTaskActivity: defineTable({
    projectId: v.id("projects"),
    sessionId: v.id("sessions"),
    numId: sessionFields.numId,
    prState: sessionFields.prState,
    review: sessionFields.review,
  }).index("by_project", ["projectId"]),
  sessions: defineTable(sessionFields)
    .index("by_repo_pr_state", ["repoId", "prState"])
    .index("by_repo_setup_pending", ["repoId", "sandboxSetupPending"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["repoId"] })
    .index("by_repo", ["repoId"])
    .index("by_repo_and_deleted", ["repoId", "deletedAt"])
    .index("by_user", ["userId"])
    .index("by_active_standalone", [
      "repoId", "status", "deletedAt", "archive.archivedAt", "projectId",
      "coordinatorOf", "previewOf", "aveThreadOf",
    ])
    .index("by_repo_and_status", ["repoId", "status"])
    .index("by_status", ["status"])
    .index("by_repo_and_numId", ["repoId", "numId"])
    .index("by_sandbox", ["sandboxId"])
    .index("by_computer_and_status", ["computerId", "status"])
    .index("by_forked_from", ["forkedFromSessionId"])
    .index("by_repo_project_deleted_archived", [
      "repoId",
      "projectId",
      "deletedAt",
      "archive.archivedAt",
    ])
    .index("by_live_work", [
      "repoId", "projectId", "deletedAt", "archive.archivedAt", "workStatus",
      "personal", "createdBy", "userId",
    ])
    .index("by_repo_workStatus_deleted_creator", [
      "repoId",
      "workStatus",
      "deletedAt",
      "createdBy",
    ])
    .index("by_inbox_project_repo", ["inboxProjectRepoId", "deletedAt", "workStatus"])
    .index("by_open_task_failure", [
      "projectId",
      "deletedAt",
      "workStatus",
      "lastReplyFailedRun",
      "createdBy",
      "repoId",
    ])
    .index("by_repo_creator_project_deleted_pr", [
      "repoId",
      "createdBy",
      "projectId",
      "deletedAt",
      "prState",
    ])
    .index("by_repo_and_updatedAt", ["repoId", "updatedAt"])
    .index("by_repo_project_workStatus_deleted_personal_updatedAt", [
      "repoId",
      "projectId",
      "workStatus",
      "deletedAt",
      "personal",
      "updatedAt",
    ])
    .index("by_repo_project_workStatus_deleted_personal_createdAt", [
      "repoId",
      "projectId",
      "workStatus",
      "deletedAt",
      "personal",
      "createdAt",
    ])
    .index("by_project_retries", ["projectId", "coordinatorRetries"])
    .index("by_project_activity", ["projectId", "workStatus", "deletedAt", "projectActivityId"])
    .index("by_project_last_turn", ["projectId", "deletedAt", "lastTurnFinishedAt"])
    .index("by_project_workStatus_deleted_retries", [
      "projectId",
      "workStatus",
      "deletedAt",
      "coordinatorRetries",
    ])
    .index("by_repo_project_deleted_review", [
      "repoId",
      "projectId",
      "deletedAt",
      "review.askedAt",
    ])
    .index("by_project_deleted_pr", ["projectId", "deletedAt", "prState"])
    .index("by_coordinator_of", ["coordinatorOf"])
    .index("by_preview_of", ["previewOf"])
    .index("by_branch", ["branchName"])
    .index("by_repo_and_legacy_task_number", ["repoId", "legacyTaskNumber"]),
  chatAgentRosters: defineTable({ agents: v.array(backgroundAgentEntryValidator) }),
  sessionChats: defineTable(sessionChatFields)
    .index("by_session", ["sessionId"])
    .index("by_repo", ["repoId"]),
  sessionRepos: defineTable(sessionRepoFields)
    .index("by_session", ["sessionId"])
    .index("by_repo", ["repoId"]),
  repoGroups: defineTable(repoGroupFields)
    .index("by_created_by", ["createdBy"])
    .index("by_team", ["teamId"]),
  openTurnActivity: defineTable({
    entityId: turnFields.entityId,
    sessionId: turnFields.sessionId,
    repoId: turnFields.repoId,
    taskRun: turnFields.taskRun,
    unasked: v.optional(v.literal(true)),
  })
    .index("by_repo_unasked", ["repoId", "unasked"])
    .index("by_session", ["sessionId"]),
  daemonTurnPrompts: defineTable({ prompt: v.string() }),
  turns: defineTable(turnFields)
    .index("by_entity_open", ["entityId", "open"])
    .index("by_session_open", ["sessionId", "open", "activityId"])
    .index("by_session_open_mode", ["sessionId", "open", "taskRun.mode"])
    .index("by_session_state_run", ["sessionId", "state", "taskRun.mode"])
    .index("by_repo_open", ["repoId", "open", "activityId"])
    .index("by_open_lease", ["open", "leaseExpiresAt"])
    .index("by_workflow", ["workflowId"]),
  chatUiPanels: defineTable(chatUiPanelFields).index("by_parent", ["parentId"]),
  chatHtmlRenders: defineTable(chatHtmlRenderFields).index("by_parent", [
    "parentId",
  ]),
  chatHtmlRenderBodies: defineTable(chatHtmlRenderBodyFields),
  envVarRequests: defineTable(envVarRequestFields).index("by_parent", [
    "parentId",
  ]),
  sessionProposals: defineTable(sessionProposalFields).index("by_parent", [
    "parentId",
  ]),
  previewToolCalls: defineTable(previewToolCallFields).index(
    "by_parent_status",
    ["parentId", "status"],
  ),
  agentUsageLimits: defineTable(agentUsageLimitFields)
    .index("by_provider_account", ["provider", "providerAccountId"])
    .index("by_provider_team", ["provider", "teamId"]),
  backgroundProcesses: defineTable(backgroundProcessFields)
    .index("by_session_and_status", ["sessionId", "status"])
    .index("by_session_and_key", ["sessionId", "key"]),
  previewCommentTasks: defineTable({
    commentId: v.id("messages"),
    sessionId: v.id("sessions"),
    linkedAt: v.number(),
    stage: v.optional(commentWorkStageValidator),
  })
    .index("by_session_and_comment", ["sessionId", "commentId"])
    .index("by_comment", ["commentId"])
    .index("by_awaited_preview", ["stage.awaitingPreviewOf"]),
  previewOrigins: defineTable({
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
    origin: v.string(),
    expiresAt: v.number(),
  })
    .index("by_sandbox", ["sandboxId"])
    .index("by_expiry", ["expiresAt"]),
  sandboxHealStamps: defineTable({
    sandboxId: v.string(),
    lastHealAt: v.number(),
  })
    .index("by_sandbox", ["sandboxId"])
    .index("by_last_heal", ["lastHealAt"]),
  sandboxActivity: defineTable(sandboxActivityFields).index("by_entity", [
    "kind",
    "entityId",
  ]),
  streamingActivity: defineTable({
    entityId: v.string(),
    currentActivity: v.string(),
    currentContent: v.optional(v.string()),
    pendingQuestion: v.optional(v.string()),
    lastUpdatedAt: v.optional(v.number()),
    chunks: v.optional(streamingChunks),
    chunkPages: v.optional(v.array(v.object({ id: v.id("streamingChunkPages"), hash: v.string() }))),
    contentChunks: v.optional(streamingChunks),
  }).index("by_entity", ["entityId"]),
  streamingChunkPages: defineTable({ entityId: v.string(), chunks: streamingChunks }),
  streamingActivityChunks: defineTable({
    entityId: v.string(),
    steps: v.string(),
  }),
  daemonLaunchLeases: defineTable({
    entityId: v.string(),
    expiresAt: v.number(),
  }).index("by_entity", ["entityId"]),
  pendingQuestions: defineTable({
    entityId: v.string(),
    toolUseId: v.string(),
    payload: v.string(),
    answer: v.optional(v.string()),
    answeredAt: v.optional(v.number()),
    claimedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_entity", ["entityId"])
    .index("by_entity_answered_created", ["entityId", "answeredAt", "createdAt"])
    .index("by_entity_tool", ["entityId", "toolUseId"]),
  documentListEntries: defineTable({
    documentCreatedAt: v.number(),
    item: v.object(docListItemFields),
    ...chatSourceFields,
  }).index("by_repo_created", ["item.repoId", "documentCreatedAt"]),
  docs: defineTable(docFields)
    .index("by_kind_deleted_entry", ["kind", "deletedAt", "listEntryId"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["repoId"] })
    .index("by_repo", ["repoId"])
    .index("by_repo_and_deleted", ["repoId", "deletedAt"])
    .index("by_repo_deleted_kind", ["repoId", "deletedAt", "kind", "listEntryId"])
    .index("by_repo_deleted_pr_runs", ["repoId", "deletedAt", "arenaPrRunsUserId"])
    .index("by_session", ["sessionId"])
    .index("by_source_session", ["sourceSessionId"])
    .index("by_source_project", ["sourceProjectId"])
    .index("by_chat_parent", ["chatParentId"])
    .index("by_repo_and_pr_url", ["repoId", "prUrl"])
    .index("by_repo_and_numId", ["repoId", "numId"]),

  chatLogEntries: defineTable(chatLogEntryFields)
    .index("by_source_session", ["sourceSessionId"])
    .index("by_source_project", ["sourceProjectId"])
    .index("by_message", ["messageId"])
    .index("by_repo", ["repoId"]),

  feedback: defineTable(feedbackValidator)
    .index("by_parent", ["parentId"])
    .index("by_message_and_user", ["messageId", "userId"])
    .index("by_repo", ["repoId"])
    .index("by_origin_user_and_created", ["origin", "userId", "createdAt"]),

  docSubscribers: defineTable(docSubscriberFields)
    .index("by_doc", ["docId"])
    .index("by_doc_and_user", ["docId", "userId"]),

  docVersions: defineTable(docVersionFields).index("by_doc", ["docId"]),

  docVersionDrafts: defineTable(docVersionDraftFields).index("by_doc", [
    "docId",
  ]),
  evaluationReports: defineTable(evaluationReportFields)
    .index("by_repo", ["repoId"])
    .index("by_doc_head", ["docId", "headSha"])
    .index("by_doc", ["docId"]),
  arenaScenarios: defineTable(arenaScenarioFields).index("by_doc", ["docId"]),
  appTabs: defineTable(appTabFields).index("by_repo", ["repoId"]),
  repoSkills: defineTable(repoSkillFields)
    .index("by_repo", ["repoId"])
    .index("by_repo_available", ["repoId", "available"])
    .index("by_repo_and_source_path", ["repoId", "sourcePath"]),
  repoSkillContents: defineTable(repoSkillContentFields).index("by_skill", [
    "skillId",
  ]),
  repoSystemSkills: defineTable(repoSystemSkillFields)
    .index("by_repo", ["repoId"])
    .index("by_repo_and_name", ["repoId", "name"]),
  harnessSkillCatalogs: defineTable(harnessSkillCatalogFields).index(
    "by_provider",
    ["provider"],
  ),
  harnessSkillReportTokens: defineTable(harnessSkillReportTokenFields)
    .index("by_token_hash", ["tokenHash"])
    .index("by_expires_at", ["expiresAt"]),
  notifications: defineTable(notificationFields)
    .index("by_user", ["userId"])
    .index("by_user_toast", ["userId", "toastAt"])
    .index("by_user_and_read", ["userId", "read"])
    .index("by_user_and_type", ["userId", "type"])
    .index("by_user_type_read_urgency", ["userId", "type", "read", "urgency"])
    .index("by_user_and_thread_root_and_read", [
      "userId",
      "threadRootId",
      "read",
    ])
    .index("by_repo", ["repoId"])
    .index("by_chat_target_type_read", ["chatTarget", "type", "read"])
    .index("by_type_and_read_and_createdAt", ["type", "read", "createdAt"]),
  pushTokens: defineTable({
    userId: v.id("users"),
    token: v.string(),
    platform: v.union(v.literal("android"), v.literal("ios")),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_token", ["token"]),
  repoEnvVars: defineTable(repoEnvVarFields).index("by_repo", ["repoId"]),
  sandboxProviderVars: defineTable({
    ownerId: v.union(v.id("githubRepos"), v.id("teams")),
    hasUsageToken: v.optional(v.boolean()),
    hasPostgresReplica: v.optional(v.boolean()),
    hasSupabaseToken: v.optional(v.boolean()),
    entries: v.array(v.object({ key: v.string(), value: v.string() })),
  }).index("by_owner", ["ownerId"]),
  repoSnapshots: defineTable(repoSnapshotFields).index("by_repo", ["repoId"]),
  snapshotBuilds: defineTable(snapshotBuildFields)
    .index("by_repo_snapshot", ["repoSnapshotId"])
    .index("by_repo_snapshot_and_status", ["repoSnapshotId", "status"])
    .index("by_status", ["status"]),
  teams: defineTable(teamFields).index("by_created_by", ["createdBy"]),
  teamMembers: defineTable(teamMemberFields)
    .index("by_team", ["teamId"])
    .index("by_team_and_role", ["teamId", "role"])
    .index("by_user", ["userId"])
    .index("by_team_and_user", ["teamId", "userId"]),

  workProfiles: defineTable(workProfileFields)
    .index("by_team", ["teamId"])
    .index("by_team_and_user", ["teamId", "userId"])
    .index("by_team_and_role", ["teamId", "role"])
    .index("by_user", ["userId"]),

  routedThreads: defineTable(routedThreadFields)
    .index("by_team_and_lastMessage", ["teamId", "lastMessageAt"])
    .index("by_source", ["sourceKind", "sourceId"])
    .index("by_source_and_topic", ["sourceId", "topicKey"]),

  routedParticipants: defineTable(routedParticipantFields)
    .index("by_thread", ["threadId"])
    .index("by_thread_and_user", ["threadId", "userId"])
    .index("by_user_and_needsReply_and_lastMessage", [
      "userId",
      "needsReply",
      "lastMessageAt",
    ]),

  routedMessages: defineTable(routedMessageFields)
    .index("by_thread", ["threadId"])
    .index("by_thread_and_created", ["threadId", "createdAt"]),
  githubWebhookDeliveries: defineTable({ deliveryId: v.string() }).index(
    "by_delivery_id",
    ["deliveryId"],
  ),
  githubWebhookEvents: defineTable({
    event: v.string(),
    action: v.string(),
    prUrl: v.optional(v.string()),
    merged: v.optional(v.boolean()),
    sessionId: v.optional(v.id("sessions")),
    status: webhookEventStatusValidator,
    createdAt: v.number(),
  }).index("by_status", ["status"]),
  userProviderAccounts: defineTable(userProviderAccountFields)
    .index("by_user_shared", ["userId", "shared"])
    .index("by_user_shared_provider", ["userId", "shared", "provider"])
    .index("by_user", ["userId"])
    .index("by_user_and_provider", ["userId", "provider"]),
  githubUserTokens: defineTable(githubUserTokenFields).index("by_user", [
    "userId",
  ]),
  githubOauthStates: defineTable(githubOauthStateFields)
    .index("by_nonce", ["nonce"])
    .index("by_expires_at", ["expiresAt"]),
  connectedAccounts: defineTable(connectedAccountFields)
    .index("by_user", ["userId"])
    .index("by_team_and_provider", ["teamId", "provider"]),
  connectorOauthStates: defineTable(connectorOauthStateFields)
    .index("by_nonce", ["nonce"])
    .index("by_expires_at", ["expiresAt"]),
  removedComputers: defineTable(removedComputerFields).index("by_token_hash", ["tokenHash"]),
  computers: defineTable(computerFields)
    .index("by_report", ["reportId"])
    .index("by_user", ["userId"])
    .index("by_token_hash", ["tokenHash"]),
  computerReports: defineTable({
    lastSeenAt: v.number(),
    usage: computerFields.usage,
  }).index("by_last_seen", ["lastSeenAt"]),
  computerSnapshots: defineTable(computerSnapshotFields)
    .index("by_computer_and_repo", ["computerId", "repoId"])
    .index("by_repo", ["repoId"]),
  preparedContents: defineTable({
    ...preparedContentsFields,
    repoId: v.id("githubRepos"),
    computerId: v.optional(v.id("computers")),
    commands: v.string(),
    recordedAt: v.number(),
  }).index("by_repo_and_computer", ["repoId", "computerId"]),
  computerCommands: defineTable(computerCommandFields)
    .index("by_computer_and_state", ["computerId", "state.kind"])
    .index("by_created", ["createdAt"]),
  teamEnvVars: defineTable(teamEnvVarFields).index("by_team", ["teamId"]),
  automations: defineTable(automationFields)
    .index("by_repo_system_deleted", ["repoId", "systemKey", "deletedAt"])
    .index("by_title", ["title"])
    .index("by_send_email_inbox", ["sendEmail", "inboxEmail"])
    .index("by_repo_deleted_creator_email", ["repoId", "deletedAt", "createdBy", "sendEmail"])
    .index("by_repo", ["repoId"])
    .index("by_repo_and_enabled", ["repoId", "enabled"])
    .index("by_repo_and_numId", ["repoId", "numId"]),

  automationRunBadges: defineTable({
    automationId: v.id("automations"),
    runId: v.id("automationRuns"),
    unread: v.boolean(),
  }).index("by_automation", ["automationId"]),
  automationRuns: defineTable(automationRunFields)
    .index("by_automation", ["automationId"])
    .index("by_automation_and_status", ["automationId", "status"])
    .index("by_automation_and_email_status", ["automationId", "email.status"])
    .index("by_automation_and_eventKey", ["automationId", "eventKey"])
    .index("by_automation_and_targetUrl", ["automationId", "targetUrl"])
    .index("by_created_session", ["createdSessionId"])
    .index("by_pushedSha", ["pushedSha"])
    .index("by_repo", ["repoId"])
    .index("by_sandbox", ["sandboxId"]),

  changelogVotes: defineTable(changelogVoteFields).index(
    "by_run_and_user_and_item",
    ["runId", "userId", "itemIndex"],
  ),

  projectRunMeters: defineTable(projectRunMeterFields).index("by_project", ["projectId"]),
  logs: defineTable(logFields)
    .index("by_repo", ["repoId"])
    .index("by_repo_and_created", ["repoId", "createdAt"])
    .index("by_entity_type", ["entityType"])
    .index("by_repo_and_entity", ["repoId", "entityId"])
    .index("by_project", ["projectId", "createdAt"])
    .index("by_repo_project_type_and_created", [
      "repoId",
      "projectId",
      "entityType",
      "createdAt",
    ]),
  logResultEvents: defineTable(logResultEventFields).index("by_log", ["logId"]),

  repoEntityCounters: defineTable(repoEntityCounterFields).index(
    "by_repo_and_type",
    ["repoId", "entityType"],
  ),

  sandboxGitCredentials: defineTable(sandboxGitCredentialsFields)
    .index("by_sandbox_id", ["sandboxId"])
    .index("by_secret", ["secret"]),

  appSettings: defineTable(appSettingsFields),

  drafts: defineTable(draftFields)
    .index("by_user_and_project", ["userId", "projectId"])
    .index("by_user_and_session", ["userId", "sessionId"])
    .index("by_user_and_chat", ["userId", "chatId"])
    .index("by_user_and_repo", ["userId", "repoId"]),

  promptStashes: defineTable(promptStashFields).index("by_user_and_repo", [
    "userId",
    "repoId",
  ]),
});

export default schema;
