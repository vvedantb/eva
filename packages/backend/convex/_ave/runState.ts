import type { Doc } from "../_generated/dataModel";

/**
 * What a running Manager Ave run does when it settles. Unset: go idle.
 * - `rerun`: run again to read what arrived during the run.
 * - `stop`: the user pressed Stop; the run stops early, then idles.
 * - `restart`: Stop, then something arrived; the run stops early, then reruns.
 *
 * A request always wins over an earlier Stop, so nothing sent after a Stop is
 * dropped. A Stop drops the requests before it.
 */
export type AveRunNext = NonNullable<Doc<"aveThreads">["runNext"]>;

type RunNextFields = Pick<
  Doc<"aveThreads">,
  "runNext" | "rerunRequested" | "cancelRequested"
>;

export function readRunNext(thread: RunNextFields): AveRunNext | undefined {
  if (thread.runNext !== undefined) return thread.runNext;
  if (thread.cancelRequested === true) return "stop";
  return thread.rerunRequested === true ? "rerun" : undefined;
}

export function runNextAfterRequest(
  current: AveRunNext | undefined,
): AveRunNext {
  return current === "stop" || current === "restart" ? "restart" : "rerun";
}

export function shouldStopRun(next: AveRunNext | undefined): boolean {
  return next === "stop" || next === "restart";
}

export function shouldRerun(next: AveRunNext | undefined): boolean {
  return next === "rerun" || next === "restart";
}

/** Clears the pending intent, legacy flags included, when a run starts or ends. */
export const clearedRunNext = {
  runNext: undefined,
  rerunRequested: undefined,
  cancelRequested: undefined,
};
