import type { Infer } from "convex/values";
import type {
  automationTriggerValidator,
  repoEventKindValidator,
} from "../_validators/tableFields";

export type RepoEventKind = Infer<typeof repoEventKindValidator>;
export type AutomationTrigger = Infer<typeof automationTriggerValidator>;

export function triggerHasEvent(
  trigger: AutomationTrigger | undefined,
  kind: RepoEventKind,
): boolean {
  return trigger?.kind === "event" && trigger.events.includes(kind);
}

export const DEFAULT_ISSUE_LABEL = "eva";

export const DAILY_STANDUP_KEY = "daily-standup";

export const REPO_EVENT_LABELS: Record<RepoEventKind, string> = {
  ci_failed: "CI fails on an Eva PR",
  pr_feedback: "someone reviews an Eva PR",
  issue_labeled: "an issue gets a label",
  pr_opened: "a PR is opened",
  pr_merged: "a PR is merged",
  pr_updated: "a commit is pushed to a PR",
  mentioned: "someone mentions Eva in a GitHub comment",
  production_alert: "an Axiom monitor alerts",
  deploy_failed: "a production deploy fails on Vercel",
  main_ci_failed: "CI fails on the default branch",
};

export const USER_REPO_EVENTS: ReadonlyArray<RepoEventKind> = [
  "pr_opened",
  "pr_updated",
  "pr_merged",
  "issue_labeled",
];

export function canRunByHand(
  trigger: AutomationTrigger | undefined,
): boolean {
  return trigger?.kind !== "event";
}
