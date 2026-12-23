import { v, type Infer } from "convex/values";
import { PREVIEW_WAKE_KINDS } from "@eva/shared/previewWake";
import { WORK_STATUSES } from "@eva/shared/taskMeta";

export function literalUnion<const Values extends readonly [string, ...string[]]>(
  values: Values,
) {
  return v.union(...values.map((value) => v.literal<Values[number]>(value)));
}

/** The statuses of a piece of work. */
export const taskStatusValidator = literalUnion(WORK_STATUSES);
type TaskStatus = Infer<typeof taskStatusValidator>;

/**
 * Statuses in the database only until `dataMigrations:b2Statuses` has run.
 * Every read maps them (`asWorkSession`); nothing writes them. They leave the
 * schema after schema-narrowing-ok: b2Statuses.
 */
export const storedTaskStatusValidator = v.union(
  taskStatusValidator,
  literalUnion(["code_review", "business_review", "cancelled"]),
);
export type StoredTaskStatus = Infer<typeof storedTaskStatusValidator>;

/** The stored values that read as `status`, for index reads. */
export const STORED_TASK_STATUSES: Record<TaskStatus, readonly StoredTaskStatus[]> = {
  draft: ["draft"],
  todo: ["todo"],
  in_progress: ["in_progress", "code_review", "business_review"],
  done: ["done", "cancelled"],
};

export const OPEN_TASK_STATUSES = [
  ...STORED_TASK_STATUSES.todo,
  ...STORED_TASK_STATUSES.in_progress,
] as const;

export const NON_DRAFT_TASK_STATUSES = [
  ...OPEN_TASK_STATUSES,
  ...STORED_TASK_STATUSES.done,
] as const;

export const RUN_STATUSES = [
  "queued",
  "running",
  "success",
  "error",
  "cancelled",
] as const;
export const runStatusValidator = v.union(
  ...RUN_STATUSES.map((status) => v.literal(status)),
);

export const logLevelValidator = v.union(
  v.literal("info"),
  v.literal("warn"),
  v.literal("error"),
);

export const roleValidator = v.union(v.literal("user"), v.literal("assistant"));

export const INTERACTION_MODES = ["default", "plan"] as const;
export type InteractionMode = (typeof INTERACTION_MODES)[number];
export const interactionModeValidator = v.union(
  v.literal("default"),
  v.literal("plan"),
);

export const SANDBOX_STATUSES = [
  "active",
  "starting",
  "stopping",
  "closed",
] as const;
export const sessionStatusValidator = literalUnion(SANDBOX_STATUSES);

export const indexingStatusValidator = v.union(
  v.literal("pending"),
  v.literal("indexing"),
  v.literal("complete"),
  v.literal("error"),
);

export const prRecapStatusValidator = v.union(
  v.literal("pending"),
  v.literal("ready"),
  v.literal("error"),
);

export const CHAT_LOG_ENTRY_KINDS = [
  "decision",
  "change",
  "research",
  "question",
  "note",
] as const;
export const chatLogEntryKindValidator = literalUnion(CHAT_LOG_ENTRY_KINDS);
export type ChatLogEntryKind = Infer<typeof chatLogEntryKindValidator>;

export const FEEDBACK_SENTIMENTS = ["positive", "negative"] as const;
export const feedbackSentimentValidator = literalUnion(FEEDBACK_SENTIMENTS);
export type FeedbackSentiment = Infer<typeof feedbackSentimentValidator>;

export const FEEDBACK_AUTHORS = ["user", "agent"] as const;
export const feedbackAuthorValidator = literalUnion(FEEDBACK_AUTHORS);

export const chatLogAuthorValidator = v.union(
  v.literal("agent"),
  v.literal("user"),
  v.literal("system"),
);

export const docKindValidator = v.union(
  v.literal("document"),
  v.literal("pr-recap"),
);

export const prRecapOriginValidator = v.literal("eva");

export const docVersionSourceValidator = v.union(
  v.literal("recap-regeneration"),
  v.literal("manual"),
);

export const evaluationStatusValidator = v.union(
  v.literal("pending"),
  v.literal("running"),
  v.literal("completed"),
  v.literal("error"),
);

export const evaluationKindValidator = v.union(
  v.literal("code"),
  v.literal("browser"),
);

export const evaluationTriggerValidator = v.literal("pr");

export const evalFixStatusValidator = v.union(
  v.literal("fixing"),
  v.literal("fix_completed"),
  v.literal("fix_error"),
);

export const themeValidator = v.union(
  v.literal("light"),
  v.literal("dark"),
  v.literal("neutral"),
  v.literal("system"),
);

export const auditSeverityValidator = v.union(
  v.literal("critical"),
  v.literal("high"),
  v.literal("medium"),
  v.literal("low"),
);

export const priorityValidator = v.union(
  v.literal("urgent"),
  v.literal("high"),
  v.literal("medium"),
  v.literal("low"),
);

export const notificationTypeValidator = v.union(
  v.literal("task_complete"),
  v.literal("task_assigned"),
  v.literal("status_changed"),
  v.literal("changes_requested"),
  v.literal("mention"),
  v.literal("system"),
  v.literal("session_archived"),
  v.literal("routed_question"),
  v.literal("thread_reply"),
  v.literal("thread_answer"),
);

export const CHAT_ENTITY_KINDS = ["session", "project"] as const;
export const chatEntityKindValidator = v.union(
  ...CHAT_ENTITY_KINDS.map((kind) => v.literal(kind)),
);
export type ChatEntityKind = Infer<typeof chatEntityKindValidator>;

export const previewWakeKindValidator = v.union(
  ...PREVIEW_WAKE_KINDS.map((kind) => v.literal(kind)),
);

export const routedThreadStatusValidator = v.union(
  v.literal("open"),
  v.literal("waiting_human"),
  v.literal("waiting_eva"),
  v.literal("resolved"),
  v.literal("cancelled"),
);

export const routedAuthorKindValidator = v.union(
  v.literal("eva"),
  v.literal("user"),
);

export const errorTypeValidator = v.union(
  v.literal("rate_limit"),
  v.literal("generic"),
);

export const deploymentStatusValidator = v.union(
  v.literal("timed_out"),
  v.literal("queued"),
  v.literal("building"),
  v.literal("deployed"),
  v.literal("error"),
);

export const roleUserValidator = v.union(
  v.literal("business"),
  v.literal("dev"),
  v.literal("designer"),
);
export type RoleUser = Infer<typeof roleUserValidator>;

export const taskOriginValidator = v.union(v.literal("feedback"), v.literal("session"));

export const snapshotScheduleValidator = v.string();

export const snapshotBuildStatusValidator = v.union(
  v.literal("running"),
  v.literal("success"),
  v.literal("error"),
);

export const snapshotBuildTriggerValidator = v.union(
  v.literal("cron"),
  v.literal("manual"),
);

export const snapshotBuildKindValidator = v.union(
  v.literal("base"),
  v.literal("seeded"),
);

export const teamMemberRoleValidator = v.union(
  v.literal("owner"),
  v.literal("member"),
);

export const runModeValidator = v.union(
  v.literal("implementation"),
  v.literal("resolve_conflicts"),
);

export const webhookEventStatusValidator = v.union(
  v.literal("pending"),
  v.literal("completed"),
  v.literal("skipped"),
);

export const accentColorValidator = v.union(
  v.literal("zinc"),
  v.literal("red"),
  v.literal("orange"),
  v.literal("amber"),
  v.literal("yellow"),
  v.literal("lime"),
  v.literal("green"),
  v.literal("emerald"),
  v.literal("teal"),
  v.literal("cyan"),
  v.literal("sky"),
  v.literal("blue"),
  v.literal("indigo"),
  v.literal("violet"),
  v.literal("purple"),
  v.literal("fuchsia"),
  v.literal("pink"),
  v.literal("rose"),
  v.literal("slate"),
  v.literal("gray"),
  v.literal("neutral"),
  v.literal("stone"),
  v.literal("taupe"),
  v.literal("mauve"),
  v.literal("mist"),
  v.literal("olive"),
);

export const DEFAULT_ACCENT_COLOR = "zinc" satisfies Infer<
  typeof accentColorValidator
>;

export const radiusValidator = v.union(
  v.literal("none"),
  v.literal("sm"),
  v.literal("md"),
  v.literal("lg"),
  v.literal("xl"),
  v.literal("full"),
);

export const fontFamilyValidator = v.union(
  v.literal("inter"),
  v.literal("roboto"),
  v.literal("poppins"),
  v.literal("dm-sans"),
  v.literal("space-grotesk"),
  v.literal("host-grotesk"),
  v.literal("geist"),
  v.literal("source-serif"),
  v.literal("jakarta"),
  v.literal("outfit"),
  v.literal("nunito"),
  v.literal("ibm-plex"),
  v.literal("figtree"),
  v.literal("instrument-sans"),
);

export const letterSpacingValidator = v.union(
  v.literal("tighter"),
  v.literal("tight"),
  v.literal("normal"),
  v.literal("wide"),
  v.literal("wider"),
);

export const FINDING_SEVERITIES = [
  "low",
  "medium",
  "high",
  "critical",
] as const;
export const findingSeverityValidator = v.union(
  ...FINDING_SEVERITIES.map((severity) => v.literal(severity)),
);
export type FindingSeverity = Infer<typeof findingSeverityValidator>;

export const taskActivityFieldValidator = v.union(
  v.literal("status"),
  v.literal("assignee"),
  v.literal("project"),
  v.literal("priority"),
  v.literal("title"),
  v.literal("description"),
  v.literal("tags"),
  v.literal("model"),
  v.literal("baseBranch"),
  v.literal("pr"),
);

export const backgroundProcessStatusValidator = v.union(
  v.literal("running"),
  v.literal("exited"),
  v.literal("killed"),
);

export const usageLimitProviderValidator = v.literal("claude");

export const usageLimitStatusValidator = v.union(
  v.literal("allowed"),
  v.literal("allowed_warning"),
  v.literal("rejected"),
);

export const usageLimitCompletenessValidator = v.union(
  v.literal("complete"),
  v.literal("partial"),
  v.literal("refused"),
);

export const notificationUrgencyValidator = v.union(
  v.literal("low"),
  v.literal("normal"),
  v.literal("high"),
);

export const notificationPrefsValidator = v.object({
  email: v.optional(v.boolean()),
  push: v.optional(v.boolean()),
  productUpdates: v.optional(v.boolean()),
});

export const ARTIFACT_STATE_SCOPES = ["user", "shared"] as const;
export const artifactStateScopeValidator = v.union(
  ...ARTIFACT_STATE_SCOPES.map((scope) => v.literal(scope)),
);
export type ArtifactStateScope = Infer<typeof artifactStateScopeValidator>;
