export const TURN_MAX_RUNTIME_MS = 8 * 60 * 60 * 1000;

export const TURN_BACKSTOP_MS = TURN_MAX_RUNTIME_MS + 30 * 60 * 1000;

const TURN_MAX_RUNTIME_HOURS = TURN_MAX_RUNTIME_MS / 3_600_000;

export const TURN_BACKSTOP_ERROR = `Turn exceeded the ${TURN_BACKSTOP_MS / 3_600_000}-hour limit`;

export const TURN_MAX_RUNTIME_ERROR =
  "The assistant exceeded the maximum turn runtime.";

export const ATTEMPT_MAX_RUNTIME_ERROR_FRAGMENT = "terminated after max runtime of";

export function isTurnMaxRuntimeError(text: string): boolean {
  return (
    text.includes(TURN_MAX_RUNTIME_ERROR) ||
    text.includes(ATTEMPT_MAX_RUNTIME_ERROR_FRAGMENT)
  );
}

export const TURN_CONTINUE_DISPLAY = `Continue: the last turn hit the ${TURN_MAX_RUNTIME_HOURS}-hour limit.`;

export const TURN_CONTINUE_PROMPT = `Your last turn reached the ${TURN_MAX_RUNTIME_HOURS}-hour runtime limit and was stopped. Eva committed your work at that point. Check git status and git log, then continue the task from where you stopped. Do not repeat finished steps. If a step is very long (a benchmark or load test), run it in the background and check on it, so one turn does not hit the limit again.`;

const USAGE_LIMIT_PATTERN =
  /out of extra usage|rate limit|usage limit|session limit|spend limit|token limit exceeded|hit your [\w\s-]*limit/;

export function isUsageLimitError(text: string): boolean {
  return USAGE_LIMIT_PATTERN.test(text.toLowerCase());
}

export const USAGE_LIMIT_RESUME_PROMPT = "Continue where you left off.";
