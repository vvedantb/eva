import { ENTITY_ID, ENTITY_ID_FIELD, UPDATE_GOAL_MUTATION } from "../config.js";
import { callConvexWithRetry } from "../http/convexClient.js";
import {
  goalAfterTurn,
  isCleanTurnEnd,
  isGoalWorkFrame,
  nextClaudeGoal,
  sameGoal,
  type ClaudeGoal,
} from "../parse/claudeGoal.js";
import { buildEntityMutationArgs } from "../runtime/daemonProcess.js";
import type { JsonObject, JsonValue } from "../types.js";
import { log } from "../utils.js";
import { isZeroWorkTaskNotificationResult } from "./claudeResult.js";

let goal: ClaudeGoal | null | undefined;
let modelWorkedThisTurn = false;
let backgroundTaskCount = 0;

type Goal = ClaudeGoal | null;
type Delivery =
  | { phase: "idle"; acknowledged?: Goal }
  | { phase: "writing"; desired: Goal }
  | { phase: "retry"; desired: Goal };

export function createGoalWriter(
  persist: (value: Goal) => Promise<void>,
  retry: (resume: () => void) => void,
) {
  let state: Delivery = { phase: "idle" };
  async function write(value: Goal) {
    state = { phase: "writing", desired: value };
    try {
      await persist(value);
    } catch {
      state = { phase: "retry", desired: state.desired };
      retry(() => {
        if (state.phase === "retry") void write(state.desired);
      });
      return;
    }
    if (!sameGoal(value, state.desired)) {
      void write(state.desired);
    } else {
      state = { phase: "idle", acknowledged: value };
    }
  }
  return (desired: Goal) => {
    if (state.phase !== "idle") {
      state.desired = desired;
    } else if (state.acknowledged === undefined || !sameGoal(state.acknowledged, desired)) {
      void write(desired);
    }
  };
}


function goalJson(value: ClaudeGoal | null): JsonValue {
  if (value === null) return null;
  return {
    objective: value.objective,
    status: value.status,
    checks: value.checks,
    ...(value.lastCheck === undefined ? {} : { lastCheck: value.lastCheck }),
  };
}

const persistGoal = createGoalWriter(
  async (value) => {
    if (!UPDATE_GOAL_MUTATION) return;
    const args = buildEntityMutationArgs(ENTITY_ID_FIELD, ENTITY_ID, {
      goal: goalJson(value),
    });
    await callConvexWithRetry("mutation", UPDATE_GOAL_MUTATION, args);
  },
  (resume) => {
    log("daemon: retrying latest goal after sync failure");
    setTimeout(resume, 10_000).unref();
  },
);

function setGoal(next: Goal): void {
  if (goal !== undefined && sameGoal(goal, next)) return;
  goal = next;
  if (!UPDATE_GOAL_MUTATION) return;
  log("daemon: goal " + (next === null ? "cleared" : next.status));
  persistGoal(next);
}

/** Feeds one SDK frame (every frame, any turn kind) to the goal tracker. */
export function trackClaudeGoalFrame(message: JsonObject): void {
  if (
    message.type === "system" &&
    message.subtype === "background_tasks_changed" &&
    Array.isArray(message.tasks)
  ) {
    backgroundTaskCount = message.tasks.length;
  }
  if (isGoalWorkFrame(message)) modelWorkedThisTurn = true;
  const next = nextClaudeGoal(goal ?? null, message);
  if (next !== undefined) setGoal(next);
  if (message.type !== "result" || isZeroWorkTaskNotificationResult(message)) {
    return;
  }
  const current = goal ?? null;
  const after = goalAfterTurn(current, {
    modelWorked: modelWorkedThisTurn,
    endedCleanly: isCleanTurnEnd(message),
    backgroundWorkRunning: backgroundTaskCount > 0,
  });
  if (after !== current) setGoal(after);
  modelWorkedThisTurn = false;
}
