export const MAX_ENABLED_ROUTINES = 10;

export const MAX_ROUTINE_FAILURES = 3;

export const ROUTINE_EVENTS = ["pr_merged", "ci_failed", "pr_feedback"] as const;
export type RoutineEvent = (typeof ROUTINE_EVENTS)[number];

export const ROUTINE_GATES = [
  "task_failed_or_stuck",
  "pr_ci_failing",
  "pr_new_review_comments",
] as const;
export type RoutineGate = (typeof ROUTINE_GATES)[number];

export const SESSION_ROUTINE_GATES = [
  "pr_ci_failing",
  "pr_new_review_comments",
] as const satisfies readonly RoutineGate[];

export type RoutineTrigger =
  | { kind: "cron"; cron: string; timeZone: string }
  | { kind: "event"; events: RoutineEvent[] };

const EVENT_TEXT: Record<RoutineEvent, string> = {
  pr_merged: "a PR merges",
  ci_failed: "CI fails on a PR",
  pr_feedback: "a PR gets review comments",
};

const GATE_TEXT: Record<RoutineGate, string> = {
  task_failed_or_stuck: "Only when a task failed or is stuck",
  pr_ci_failing: "Only when a PR has failing CI",
  pr_new_review_comments: "Only when a PR has new review comments",
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_PLURALS = [
  "Sundays",
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
];

const NUMBER = /^\d{1,2}$/;

function dayIndex(field: string): number | null {
  if (!NUMBER.test(field)) return null;
  const day = Number(field) % 7;
  return Number(field) <= 7 ? day : null;
}

function dayList(field: string): number[] | null {
  if (field === "1-5") return [1, 2, 3, 4, 5];
  const days = field.split(",").map(dayIndex);
  if (days.some((day) => day === null)) return null;
  return [...new Set(days.filter((day) => day !== null))].sort((a, b) => a - b);
}

function daysText(days: readonly number[]): string {
  const key = days.join(",");
  if (key === "1,2,3,4,5") return "Weekdays";
  if (key === "0,6") return "Weekends";
  if (key === "0,1,2,3,4,5,6") return "Daily";
  const only = days.length === 1 ? days[0] : undefined;
  if (only !== undefined) return DAY_PLURALS[only] ?? key;
  return days.map((day) => DAY_NAMES[day]).join(", ");
}

const pad = (value: string) => value.padStart(2, "0");

export function cronText(cron: string): string {
  const fields = cron.trim().split(/\s+/);
  const fallback = `Cron ${cron.trim()}`;
  if (fields.length !== 5) return fallback;
  const [minute = "", hour = "", dayOfMonth = "", month = "", dayOfWeek = ""] =
    fields;
  if (month !== "*") return fallback;
  const step = /^\*\/(\d+)$/.exec(minute);
  if (step && hour === "*" && dayOfMonth === "*" && dayOfWeek === "*") {
    return `Every ${step[1]} minutes`;
  }
  if (!NUMBER.test(minute)) return fallback;
  if (hour === "*" && dayOfMonth === "*" && dayOfWeek === "*") {
    return `Hourly at :${pad(minute)}`;
  }
  if (!NUMBER.test(hour)) return fallback;
  const time = `${pad(hour)}:${pad(minute)}`;
  if (dayOfMonth === "*" && dayOfWeek === "*") return `Daily ${time}`;
  if (NUMBER.test(dayOfMonth) && dayOfWeek === "*") {
    return `Monthly on day ${Number(dayOfMonth)}, ${time}`;
  }
  if (dayOfMonth !== "*") return fallback;
  const days = dayList(dayOfWeek);
  return days === null ? fallback : `${daysText(days)} ${time}`;
}

export function routineEventsText(events: readonly RoutineEvent[]): string {
  return `When ${events.map((event) => EVENT_TEXT[event]).join(" or ")}`;
}

export function routineTriggerText(trigger: RoutineTrigger): string {
  return trigger.kind === "cron"
    ? cronText(trigger.cron)
    : routineEventsText(trigger.events);
}

export function routineGateText(gate: RoutineGate): string {
  return GATE_TEXT[gate];
}
