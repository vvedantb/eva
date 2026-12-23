import type { Doc } from "@eva/backend";
import dayjs from "./utils/dayjs";
import {
  projectTaskView,
  type ProjectTaskRow,
  type ProjectTaskView,
} from "./projectView";

export const PROJECT_LEDGER_CLOCK_MS = 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Events shown before "Show all": the newest decisions, answers, launches and estimate changes. */
export const LEDGER_RECENT_EVENTS = 12;

export type ProjectEstimate = Pick<
  Doc<"projectEstimates">,
  "earliestAt" | "latestAt" | "reason" | "createdAt"
>;

/**
 * The estimate bar. Ratios are shares of the whole bar, which runs from the
 * project's start to the latest finish of the newest estimate.
 */
export type EstimateBar =
  | { kind: "none" }
  | {
      kind: "running";
      elapsedRatio: number;
      earliestRatio: number;
      label: string;
      finish: string;
    }
  | { kind: "overdue"; label: string; finish: string }
  | { kind: "done"; label: string };

function timeLeft(from: number, to: number): string {
  const inDays = to >= 2 * DAY_MS;
  const unitMs = inDays ? DAY_MS : HOUR_MS;
  const low = Math.floor(from / unitMs);
  const high = Math.max(1, Math.ceil(to / unitMs));
  const unit = inDays ? "day" : "hour";
  const noun = high === 1 ? unit : `${unit}s`;
  if (low <= 0) return `Up to ${high} ${noun} left`;
  return low === high
    ? `About ${high} ${noun} left`
    : `${low}–${high} ${noun} left`;
}

/** The finish window as dates, or as clock times when it falls in one day. */
export function estimateFinish(
  estimate: Pick<ProjectEstimate, "earliestAt" | "latestAt">,
): string {
  const from = dayjs(estimate.earliestAt);
  const to = dayjs(estimate.latestAt);
  if (!from.isSame(to, "day")) {
    return `${from.format(from.isSame(to, "month") ? "D" : "D MMM")}–${to.format("D MMM")}`;
  }
  const start = from.format("HH:mm");
  const end = to.format("HH:mm");
  return `${to.format("D MMM")}, ${start === end ? end : `${start}–${end}`}`;
}

export function projectEstimateBar(
  project: { startedAt: number; completedAt?: number },
  estimates: readonly ProjectEstimate[],
  now: number,
): EstimateBar {
  const byTime = [...estimates].sort((a, b) => a.createdAt - b.createdAt);
  const latest = byTime[byTime.length - 1];
  if (latest === undefined) return { kind: "none" };
  if (project.completedAt !== undefined) {
    return {
      kind: "done",
      label: `Done ${dayjs(project.completedAt).format("D MMM")}`,
    };
  }
  const finish = estimateFinish(latest);
  if (now >= latest.latestAt) {
    return { kind: "overdue", label: "Past the estimate", finish };
  }
  const startedAt = Math.min(project.startedAt, byTime[0].createdAt);
  const total = latest.latestAt - startedAt;
  const share = (at: number) =>
    Math.min(1, Math.max(0, (at - startedAt) / total));
  return {
    kind: "running",
    elapsedRatio: share(now),
    earliestRatio: share(latest.earliestAt),
    label: timeLeft(latest.earliestAt - now, latest.latestAt - now),
    finish,
  };
}

type LedgerLogEntry = Pick<
  Doc<"chatLogEntries">,
  "kind" | "title" | "body" | "createdAt"
> & { _id: string; supersededById?: string };

type LedgerTask = ProjectTaskRow & { title: string; shippedAt?: number };

export type LedgerEvent<Task extends LedgerTask = LedgerTask> = {
  key: string;
  at: number;
} & (
  | {
      kind: "log";
      logKind: LedgerLogEntry["kind"];
      title: string;
      body?: string;
    }
  | { kind: "estimate"; title: string; body: string }
  | { kind: "launched"; title: string; tasks: Task[] }
);

const KEY_LOG_KINDS: ReadonlySet<LedgerLogEntry["kind"]> = new Set([
  "decision",
  "question",
]);

/** Estimates that keep the same finish window are left out. */
function estimateEvents(
  estimates: readonly ProjectEstimate[],
): LedgerEvent<never>[] {
  let previous: string | undefined;
  return [...estimates]
    .sort((a, b) => a.createdAt - b.createdAt)
    .flatMap((estimate) => {
      const finish = estimateFinish(estimate);
      const before = previous;
      previous = finish;
      if (before === finish) return [];
      return [
        {
          kind: "estimate" as const,
          key: `estimate:${estimate.createdAt}`,
          at: estimate.createdAt,
          title:
            before === undefined
              ? `Estimated finish: ${finish}`
              : `Estimate moved from ${before} to ${finish}`,
          body: estimate.reason,
        },
      ];
    });
}

/** Launches with no other event between them on the same day share one row. */
function mergeLaunches<Task extends LedgerTask>(
  events: readonly LedgerEvent<Task>[],
): LedgerEvent<Task>[] {
  const merged: LedgerEvent<Task>[] = [];
  for (const event of events) {
    const last = merged[merged.length - 1];
    if (
      event.kind === "launched" &&
      last?.kind === "launched" &&
      dayjs(last.at).isSame(event.at, "day")
    ) {
      const tasks = [...last.tasks, ...event.tasks];
      merged[merged.length - 1] = {
        ...event,
        key: last.key,
        tasks,
        title: `${tasks.length} tasks finished`,
      };
    } else {
      merged.push(event);
    }
  }
  return merged;
}

export function projectLedgerHistory<Task extends LedgerTask>(
  source: {
    log: readonly LedgerLogEntry[];
    estimates: readonly ProjectEstimate[];
    tasks: readonly Task[];
  },
  showAll: boolean,
): {
  days: Array<{ day: string; events: LedgerEvent<Task>[] }>;
  hiddenCount: number;
} {
  const log = source.log
    .filter((entry) => entry.supersededById === undefined)
    .map(
      (entry): LedgerEvent<Task> => ({
        kind: "log",
        key: entry._id,
        at: entry.createdAt,
        logKind: entry.kind,
        title: entry.title,
        body: entry.body,
      }),
    );
  const launched = source.tasks.flatMap((task): LedgerEvent<Task>[] =>
    task.shippedAt === undefined || task.locked === true
      ? []
      : [
          {
            kind: "launched",
            key: `launched:${task._id}`,
            at: task.shippedAt,
            title: "1 task finished",
            tasks: [task],
          },
        ],
  );
  const inOrder = (events: LedgerEvent<Task>[]) =>
    mergeLaunches(events.sort((a, b) => a.at - b.at));
  const all = inOrder([...log, ...estimateEvents(source.estimates), ...launched]);
  const recent = inOrder([
    ...log.filter(
      (event) => event.kind === "log" && KEY_LOG_KINDS.has(event.logKind),
    ),
    ...estimateEvents(source.estimates),
    ...launched,
  ]).slice(-LEDGER_RECENT_EVENTS);
  const shown = showAll ? all : recent;

  const days: Array<{ day: string; events: LedgerEvent<Task>[] }> = [];
  for (const event of shown) {
    const day = dayjs(event.at).format("D MMM YYYY");
    const last = days[days.length - 1];
    if (last?.day === day) last.events.push(event);
    else days.push({ day, events: [event] });
  }
  return { days, hiddenCount: Math.max(0, all.length - recent.length) };
}

/** The tasks under "Now": the ones under way, then the ones not started. */
export function projectLedgerTasks<Task extends ProjectTaskRow>(
  tasks: readonly Task[],
  failedTaskIds: ReadonlySet<string>,
): {
  active: Array<{ row: Task; view: ProjectTaskView }>;
  notStarted: Array<{ row: Task; view: ProjectTaskView }>;
} {
  const open = tasks
    .map((row) => ({ row, view: projectTaskView(row, failedTaskIds.has(row._id)) }))
    .filter(({ view }) => view.stage !== "launched" && view.stage !== "cancelled");
  return {
    active: open.filter(({ view }) => view.stage !== "todo"),
    notStarted: open.filter(({ view }) => view.stage === "todo"),
  };
}

export function notStartedLabel(count: number): string {
  return `${count} ${count === 1 ? "task" : "tasks"} not started`;
}
