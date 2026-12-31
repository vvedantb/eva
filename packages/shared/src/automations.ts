import {
  type api,
  CHANGELOG_AUTOMATION_TITLE,
  DEFAULT_ISSUE_LABEL,
  REPO_EVENT_LABELS,
  triggerHasEvent,
  USER_REPO_EVENTS,
  type AutomationTrigger,
  type Doc,
  type RunEmail,
  type RepoEventKind,
} from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import cronstrue from "cronstrue";

export { canResendRunEmail, canRunByHand, type RunEmail } from "@eva/backend";

export const CRON_TRIGGER: AutomationTrigger = { kind: "cron" };

export const AUTO_MERGE_DESCRIPTION =
  "Merges without a person's approval once every check and Eva's PR review pass. While PR reviews are off, you merge every fix. You always merge fixes that touch the schema, migrations, CI, tests that were removed or skipped, or a check and its limits.";

export function automationTriggerOf(automation: { trigger?: AutomationTrigger }): AutomationTrigger {
  return automation.trigger ?? CRON_TRIGGER;
}

export function triggerForKind(kind: AutomationTrigger["kind"]): AutomationTrigger {
  return kind === "event" ? { kind: "event", events: ["pr_merged"] } : CRON_TRIGGER;
}

export function withTriggerEvent(
  trigger: Extract<AutomationTrigger, { kind: "event" }>,
  event: RepoEventKind,
  on: boolean,
): AutomationTrigger {
  return {
    ...trigger,
    events: on
      ? USER_REPO_EVENTS.filter((candidate) => candidate === event || trigger.events.includes(candidate))
      : trigger.events.filter((candidate) => candidate !== event),
  };
}

export function createsTasks(trigger: AutomationTrigger): boolean {
  return (
    triggerHasEvent(trigger, "issue_labeled") ||
    triggerHasEvent(trigger, "production_alert") ||
    triggerHasEvent(trigger, "deploy_failed") ||
    triggerHasEvent(trigger, "main_ci_failed")
  );
}

export function repoEventTitle(event: RepoEventKind): string {
  const label = REPO_EVENT_LABELS[event];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function describeTrigger(trigger: AutomationTrigger): string | null {
  if (trigger.kind === "cron" || trigger.events.length === 0) return null;
  const phrases = trigger.events.map((event) =>
    event === "issue_labeled"
      ? `an issue is labelled "${trigger.label ?? DEFAULT_ISSUE_LABEL}"`
      : REPO_EVENT_LABELS[event],
  );
  const last = phrases.pop();
  return phrases.length === 0 ? `Runs when ${last}` : `Runs when ${phrases.join(", ")} or ${last}`;
}

function getOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}

function offsetCronHour(expression: string, offsetMin: number): string | null {
  const parts = expression.trim().split(/\s+/);
  if (parts.length < 5) return null;
  const [min, hour, ...rest] = parts;
  if (min === undefined || hour === undefined) return null;
  const minNum = parseInt(min, 10);
  const hourNum = parseInt(hour, 10);
  if (isNaN(minNum) || isNaN(hourNum) || min !== String(minNum) || hour !== String(hourNum)) return null;
  const total = hourNum * 60 + minNum + offsetMin;
  const newHour = ((Math.floor(total / 60) % 24) + 24) % 24;
  const newMin = ((total % 60) + 60) % 60;
  return [String(newMin), String(newHour), ...rest].join(" ");
}

export function localCronToUtc(localExpr: string): string {
  return offsetCronHour(localExpr, -getOffsetMinutes()) ?? localExpr;
}

export function utcCronToLocal(utcExpr: string): string {
  return offsetCronHour(utcExpr, getOffsetMinutes()) ?? utcExpr;
}

export function describeCron(utcExpression: string): { valid: true; text: string } | { valid: false; partial: boolean } {
  const parts = utcExpression.trim().split(/\s+/);
  if (parts.length < 5) return { valid: false, partial: true };
  try {
    return { valid: true, text: cronstrue.toString(utcCronToLocal(utcExpression), { use24HourTimeFormat: false }) };
  } catch {
    return { valid: false, partial: false };
  }
}

export function automationWhenText(automation: { trigger?: AutomationTrigger; cronSchedule: string }): string {
  const event = describeTrigger(automationTriggerOf(automation));
  if (event) return event;
  const cron = describeCron(automation.cronSchedule);
  return cron.valid ? cron.text : automation.cronSchedule;
}

export function automationRunTone(status: string): "success" | "destructive" | "warning" | "secondary" {
  if (status === "success") return "success";
  if (status === "error") return "destructive";
  if (status === "running") return "warning";
  return "secondary";
}

export function isAutomationRunActive(status: string): boolean {
  return status === "running" || status === "queued";
}

export type AutomationRun = FunctionReturnType<typeof api.automations.listRuns>["page"][number];

export const MAKE_VIDEO_DESCRIPTION =
  "After each successful run, an agent records the app and makes a video of the report, with titles and music.";

export type RunVideoView =
  | { kind: "none" }
  | { kind: "missing" }
  | { kind: "making" }
  | { kind: "failed"; error: string }
  | { kind: "shown"; url: string; whatsNew: "add" | "added" | null };

export function runVideoView(
  automation: Pick<Doc<"automations">, "title" | "makeVideo">,
  run: AutomationRun,
): RunVideoView {
  const { video, videoUrl } = run;
  if (video === undefined) {
    return automation.makeVideo === true && run.status === "success" && run.resultSummary
      ? { kind: "missing" }
      : { kind: "none" };
  }
  if (video.status === "making") return { kind: "making" };
  if (video.status === "failed") return { kind: "failed", error: video.error };
  if (videoUrl === undefined) return { kind: "failed", error: "The video file is gone" };
  if (video.status === "published") return { kind: "shown", url: videoUrl, whatsNew: "added" };
  return {
    kind: "shown",
    url: videoUrl,
    whatsNew: automation.title === CHANGELOG_AUTOMATION_TITLE ? "add" : null,
  };
}

export function runEmailStatusLabel(email: RunEmail): string {
  switch (email.status) {
    case "draft":
      return "Email draft";
    case "sending":
      return "Sending email";
    case "sent":
      return email.undeliveredUserIds === undefined
        ? "Email sent"
        : `Email sent, ${email.undeliveredUserIds.length} not delivered`;
    case "failed":
      return "Email not sent";
    case "discarded":
      return "Email discarded";
  }
}

export interface AutomationGroup<T> {
  key: string;
  title: string;
  members: [T, ...T[]];
}

/**
 * The same automation across apps as one group: built-ins by their system key,
 * the rest by title. Groups and their members keep the order of `automations`.
 */
export function groupAutomations<T extends { title: string; systemKey?: string }>(
  automations: readonly T[],
): AutomationGroup<T>[] {
  const groups = new Map<string, AutomationGroup<T>>();
  for (const automation of automations) {
    const key =
      automation.systemKey !== undefined
        ? `system:${automation.systemKey}`
        : `title:${automation.title.trim().toLowerCase()}`;
    const group = groups.get(key);
    if (group) group.members.push(automation);
    else groups.set(key, { key, title: automation.title, members: [automation] });
  }
  return [...groups.values()];
}

export interface HubAutomation<App, Entry> {
  entry: Entry;
  installs: { app: App; entry: Entry }[];
  missing: App[];
}

/** The built-in automations of several apps as one catalog, in the first app's order. */
export function mergeSystemAutomations<App, Entry extends { key: string; installed: boolean }>(
  perApp: readonly { app: App; entries: readonly Entry[] }[],
): HubAutomation<App, Entry>[] {
  const hub = new Map<string, HubAutomation<App, Entry>>();
  for (const { app, entries } of perApp) {
    for (const entry of entries) {
      const found = hub.get(entry.key) ?? { entry, installs: [], missing: [] };
      hub.set(entry.key, found);
      if (entry.installed) found.installs.push({ app, entry });
      else found.missing.push(app);
    }
  }
  return [...hub.values()];
}
