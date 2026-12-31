export type SandboxIdlePauseMode = "off" | "on";

export const IDLE_PAUSE_DEFAULTS = {
  mode: "on",
  afterAgentMinutes: 5,
  afterInteractionMinutes: 60,
} as const satisfies {
  mode: SandboxIdlePauseMode;
  afterAgentMinutes: number;
  afterInteractionMinutes: number;
};

export const ACTIVITY_TOUCH_MIN_INTERVAL_MS = 60_000;

export function shouldTouchActivity(
  existing: number | undefined,
  now: number,
): boolean {
  return (
    existing === undefined || now - existing >= ACTIVITY_TOUCH_MIN_INTERVAL_MS
  );
}

export const STREAMING_BUSY_WINDOW_MS = 15 * 60_000;

export function isStreamingRowFresh(
  row: { lastUpdatedAt?: number; _creationTime: number },
  now: number,
): boolean {
  return (
    now - Math.max(row.lastUpdatedAt ?? 0, row._creationTime) <
    STREAMING_BUSY_WINDOW_MS
  );
}

export interface IdleThresholds {
  mode: SandboxIdlePauseMode;
  afterAgentMs: number;
  afterInteractionMs: number;
}

export interface IdleSettingsSource {
  sandboxIdlePauseMode?: SandboxIdlePauseMode;
  sandboxIdleAfterAgentMinutes?: number;
  sandboxIdleAfterInteractionMinutes?: number;
}

const MINUTE_MS = 60_000;

function clampMinutes(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.floor(value));
}

export function resolveIdleThresholds(
  doc: IdleSettingsSource | null | undefined,
): IdleThresholds {
  const afterAgentMinutes = clampMinutes(
    doc?.sandboxIdleAfterAgentMinutes,
    IDLE_PAUSE_DEFAULTS.afterAgentMinutes,
  );
  const afterInteractionMinutes = clampMinutes(
    doc?.sandboxIdleAfterInteractionMinutes,
    IDLE_PAUSE_DEFAULTS.afterInteractionMinutes,
  );
  return {
    mode: doc?.sandboxIdlePauseMode ?? IDLE_PAUSE_DEFAULTS.mode,
    afterAgentMs: afterAgentMinutes * MINUTE_MS,
    afterInteractionMs: afterInteractionMinutes * MINUTE_MS,
  };
}

export function fallbackLastActivity(
  candidates: Array<number | undefined>,
  creationTime: number,
): number {
  for (const candidate of candidates) {
    if (candidate !== undefined) return candidate;
  }
  return creationTime;
}

export type IdlePauseDecision =
  | { action: "pause"; idleMinutes: number }
  | { action: "skip"; reason: "off" | "not-active" | "busy" | "present" }
  | { action: "skip"; reason: "within-grace"; deadline: number };

export interface IdleDeadlineInput {
  lastUserActivityAt: number;
  lastAgentFinishedAt?: number;
  thresholds: Pick<IdleThresholds, "afterAgentMs" | "afterInteractionMs">;
}

export function idleDeadline(input: IdleDeadlineInput): number {
  return Math.max(
    (input.lastAgentFinishedAt ?? 0) + input.thresholds.afterAgentMs,
    input.lastUserActivityAt + input.thresholds.afterInteractionMs,
  );
}

export interface IdlePauseInput extends IdleDeadlineInput {
  now: number;
  mode: SandboxIdlePauseMode;
  status: string | undefined;
  busy: boolean;
  present: boolean;
}

export function decideIdlePause(input: IdlePauseInput): IdlePauseDecision {
  if (input.mode === "off") return { action: "skip", reason: "off" };
  if (input.status !== "active") {
    return { action: "skip", reason: "not-active" };
  }
  if (input.busy) return { action: "skip", reason: "busy" };
  if (input.present) return { action: "skip", reason: "present" };

  const deadline = idleDeadline(input);
  if (input.now < deadline) {
    return { action: "skip", reason: "within-grace", deadline };
  }

  const lastActivity = Math.max(
    input.lastUserActivityAt,
    input.lastAgentFinishedAt ?? 0,
  );
  return {
    action: "pause",
    idleMinutes: Math.max(0, Math.floor((input.now - lastActivity) / MINUTE_MS)),
  };
}
