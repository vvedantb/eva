import type { Doc } from "../_generated/dataModel";

/**
 * An automation is active (fires on cron and events), paused (runs only by
 * hand) or deleted. Deleted is terminal for every edit; only reinstalling a
 * system automation brings its row back, run history and all.
 */
export type AutomationLifecycle = "active" | "paused" | "deleted";

export type AutomationLifecycleEvent =
  | "enable"
  | "disable"
  | "delete"
  | "reinstall";

type LifecycleFields = Pick<Doc<"automations">, "enabled" | "deletedAt">;

export function automationLifecycle(doc: LifecycleFields): AutomationLifecycle {
  if (doc.deletedAt !== undefined) return "deleted";
  return doc.enabled ? "active" : "paused";
}

/** The next state, or null when the event is not allowed from `from`. */
export function nextAutomationLifecycle(
  from: AutomationLifecycle,
  event: AutomationLifecycleEvent,
): AutomationLifecycle | null {
  if (event === "reinstall") return "active";
  if (from === "deleted") return null;
  if (event === "delete") return "deleted";
  return event === "enable" ? "active" : "paused";
}

/**
 * The row fields for `event`, or a thrown error when it is not allowed.
 * Every writer of `enabled` / `deletedAt` goes through here.
 */
export function automationLifecyclePatch(
  doc: LifecycleFields,
  event: AutomationLifecycleEvent,
  now: number,
): { enabled: boolean; deletedAt: number | undefined } {
  const next = nextAutomationLifecycle(automationLifecycle(doc), event);
  if (next === null) throw new Error("Automation was deleted");
  return {
    enabled: next === "active",
    deletedAt: next === "deleted" ? now : undefined,
  };
}

/** Cron ticks, repo events and alert webhooks start runs only when active. */
export function automationFires(doc: LifecycleFields): boolean {
  return automationLifecycle(doc) === "active";
}

/** Edits and runs by hand need an automation that is not deleted. */
export function assertAutomationLive(doc: LifecycleFields): void {
  if (automationLifecycle(doc) === "deleted") {
    throw new Error("Automation was deleted");
  }
}
