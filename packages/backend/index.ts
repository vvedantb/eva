export type { Id, Doc } from "./convex/_generated/dataModel";
export type {
  AgentGoal,
  BackgroundAgentEntry,
} from "./convex/_validators/tableFields";
export type { SandboxOwner } from "./convex/_sandbox/owner";
export type { DesktopStreamer } from "./convex/_sandbox/desktopStreamer";
export type { PrOwnerRef } from "./convex/_pullRequests/store";
export type { ChatEntityKind } from "./convex/_validators/enums";
export { api } from "./convex/_generated/api";
export { GITHUB_AUTH_REQUIRED, isGitHubAuthRequiredError } from "./convex/_github/authErrors";
export { publishErrorNeedsForcePush } from "./convex/_sandbox_runtime/divergedPublish";
export {
  taskScheduledAt,
  type TaskRunSource,
} from "./convex/_agentTasks/runState";
export {
  findUsageLimitHold,
  isHeldByUsageLimit,
  parseUsageLimitResetTime,
} from "./convex/_queues/usageLimitReset";
export { CHANGELOG_AUTOMATION_TITLE } from "./convex/_changelog/entry";
export { canResendRunEmail, type RunEmail } from "./convex/_automations/emailStatus";
export {
  canRunByHand,
  DAILY_STANDUP_KEY,
  DEFAULT_ISSUE_LABEL,
  REPO_EVENT_LABELS,
  triggerHasEvent,
  USER_REPO_EVENTS,
  type AutomationTrigger,
  type RepoEventKind,
} from "./convex/_automationEvents/labels";
export {
  INCOMPLETE_PR_RECAP_MESSAGE,
  hasStoredRecap,
  isIncompleteReadyRecap,
  isViewableRecap,
} from "./convex/_prRecapWorkflow/recapState";
export { type RecapWalkthroughStep } from "./convex/_prRecapWorkflow/walkthrough";
export {
  CONNECTOR_ENV_KEYS,
  CONNECTOR_PROVIDERS,
} from "./convex/_connectors/providers";
export {
  ARTIFACT_STATE_SCOPES,
  CHAT_LOG_ENTRY_KINDS,
  DEFAULT_ACCENT_COLOR,
  FEEDBACK_AUTHORS,
  FEEDBACK_SENTIMENTS,
} from "./convex/_validators/enums";
export {
  DEFAULT_AI_MODEL,
  CLAUDE_AUTH_ENV_KEYS,
  CODEX_AUTH_ENV_KEYS,
  OPENCODE_AUTH_ENV_KEYS,
  CURSOR_AUTH_ENV_KEYS,
  PROVIDER_CONFIG_KEY,
  PROVIDER_LABELS,
  PROVIDER_PRIMARY_AUTH_KEY,
  findAIModelOption,
  contextWindowForRawModel,
  getAIModelProvider,
  getVisibleAIModelOptions,
  getSimpleViewModelOptions,
  SIMPLE_VIEW_MODEL_LADDER,
  snapToSimpleViewLadder,
  getModelTraits,
  resolveTraitsForDisplay,
  buildTraitsExecutionPayload,
  getReasoningLevelLabel,
  modelTraitSummary,
  normalizeAIModel,
  storedTraitsFromRepoDefaults,
  type AIModel,
  type AIProvider,
  type ReasoningLevel,
  type StoredModelTraits,
  type ModelTraitsExecutionArgs,
} from "./convex/_validators/aiModels";
export { PERSONALISATION_PRESETS } from "./convex/_validators/personalisation";
export {
  SHORTCUT_DEFS,
  SHORTCUT_IDS,
  SHORTCUT_SECTIONS,
  shortcutDef,
  type ShortcutDef,
  type ShortcutId,
} from "./convex/_validators/shortcuts";
