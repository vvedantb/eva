import { z } from "zod";
import type { Infer } from "convex/values";
import type { usageLimitWindowValidator } from "../validators";

export type UsageWindow = Infer<typeof usageLimitWindowValidator>;

const CLAUDE_WINDOW_LABELS: Record<string, string> = {
  five_hour: "5h",
  seven_day: "Weekly (all models)",
  seven_day_oauth_apps: "Weekly (apps)",
  seven_day_opus: "Weekly (Opus)",
  seven_day_sonnet: "Weekly (Sonnet)",
};

const FIXED_WINDOW_KEYS = [
  "five_hour",
  "seven_day",
  "seven_day_opus",
  "seven_day_sonnet",
  "seven_day_oauth_apps",
] as const;

const windowSchema = z
  .object({
    utilization: z.number().nullish(),
    resets_at: z.string().nullish(),
  })
  .passthrough();

const scopedLimitSchema = z
  .object({
    kind: z.string().nullish(),
    percent: z.number().nullish(),
    resets_at: z.union([z.number(), z.string()]).nullish(),
    scope: z
      .object({
        model: z
          .object({ display_name: z.string().nullish() })
          .passthrough()
          .nullish(),
      })
      .passthrough()
      .nullish(),
  })
  .passthrough();

const rateLimitsSchema = z
  .object({
    five_hour: windowSchema.nullish(),
    seven_day: windowSchema.nullish(),
    seven_day_oauth_apps: windowSchema.nullish(),
    seven_day_opus: windowSchema.nullish(),
    seven_day_sonnet: windowSchema.nullish(),
  })
  .passthrough();

export const claudeUsageBodySchema = z
  .object({
    five_hour: windowSchema.nullish(),
    seven_day: windowSchema.nullish(),
    seven_day_oauth_apps: windowSchema.nullish(),
    seven_day_opus: windowSchema.nullish(),
    seven_day_sonnet: windowSchema.nullish(),
    rate_limits: rateLimitsSchema.nullish(),
    limits: z.array(scopedLimitSchema).nullish(),
  })
  .passthrough();

export type ClaudeUsageBody = z.infer<typeof claudeUsageBodySchema>;

export function hasPlanRateLimits(body: ClaudeUsageBody): boolean {
  return readClaudeUsageWindows(body).length > 0;
}

function finiteOrUndefined(
  value: number | null | undefined,
): number | undefined {
  if (typeof value !== "number") return undefined;
  return Number.isFinite(value) ? value : undefined;
}

function isoToMs(value: string | null | undefined): number | undefined {
  if (typeof value !== "string") return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function scopedResetsAtMs(
  value: number | string | null | undefined,
): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.round(value * 1000) : undefined;
  }
  return isoToMs(value);
}

function pushWindow(
  windows: UsageWindow[],
  key: string,
  label: string,
  utilization: number | undefined,
  resetsAt: number | undefined,
): void {
  if (utilization === undefined && resetsAt === undefined) return;
  windows.push({
    key,
    label,
    ...(utilization === undefined ? {} : { utilization }),
    ...(resetsAt === undefined ? {} : { resetsAt }),
  });
}

function msToIso(ms: number): string {
  return new Date(ms).toISOString();
}

const UNIFIED_HEADER_WINDOWS = [
  { key: "five_hour", suffix: "5h" },
  { key: "seven_day", suffix: "7d" },
  {
    key: "model_scoped:Fable",
    suffix: "7d_oi",
    displayName: "Fable",
  },
] as const;

export function readUnifiedRateLimitHeaders(
  header: (name: string) => string | undefined,
): UsageWindow[] {
  const windows: UsageWindow[] = [];
  for (const spec of UNIFIED_HEADER_WINDOWS) {
    const utilization = fractionToPercent(
      header(`anthropic-ratelimit-unified-${spec.suffix}-utilization`),
    );
    const resetsAt = unixSecondsToMs(
      header(`anthropic-ratelimit-unified-${spec.suffix}-reset`),
    );
    const label =
      "displayName" in spec
        ? `Weekly (${spec.displayName})`
        : (CLAUDE_WINDOW_LABELS[spec.key] ?? spec.key);
    pushWindow(windows, spec.key, label, utilization, resetsAt);
  }
  return windows;
}

type UnifiedScopedLimit = {
  kind: string;
  percent?: number;
  resets_at?: number;
  scope: { model: { display_name: string } };
};

export function claudeUsageBodyFromUnifiedHeaders(
  header: (name: string) => string | undefined,
): ClaudeUsageBody | null {
  const windows = readUnifiedRateLimitHeaders(header);
  if (windows.length === 0) return null;
  const raw: Record<string, { utilization?: number; resets_at?: string }> = {};
  const limits: UnifiedScopedLimit[] = [];
  for (const window of windows) {
    if (window.key.startsWith("model_scoped:")) {
      const name = window.key.slice("model_scoped:".length);
      limits.push({
        kind: "weekly_scoped",
        ...(window.utilization === undefined
          ? {}
          : { percent: window.utilization }),
        ...(window.resetsAt === undefined
          ? {}
          : { resets_at: window.resetsAt / 1000 }),
        scope: { model: { display_name: name } },
      });
      continue;
    }
    raw[window.key] = {
      ...(window.utilization === undefined
        ? {}
        : { utilization: window.utilization }),
      ...(window.resetsAt === undefined
        ? {}
        : { resets_at: msToIso(window.resetsAt) }),
    };
  }
  const parsed = claudeUsageBodySchema.safeParse({
    ...raw,
    ...(limits.length === 0 ? {} : { limits }),
  });
  if (!parsed.success) return null;
  return parsed.data;
}

function fractionToPercent(value: string | undefined): number | undefined {
  if (value === undefined || value.length === 0) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.round(parsed * 10_000) / 100;
}

function unixSecondsToMs(value: string | undefined): number | undefined {
  if (value === undefined || value.length === 0) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.round(parsed * 1000);
}

export function readClaudeUsageWindows(body: ClaudeUsageBody): UsageWindow[] {
  const windows: UsageWindow[] = [];
  const nested = body.rate_limits;
  const seen = new Set<string>();
  for (const key of FIXED_WINDOW_KEYS) {
    const entry = body[key] ?? nested?.[key];
    if (entry === undefined || entry === null) continue;
    pushWindow(
      windows,
      key,
      CLAUDE_WINDOW_LABELS[key] ?? key,
      finiteOrUndefined(entry.utilization),
      isoToMs(entry.resets_at),
    );
    seen.add(key);
  }
  for (const entry of body.limits ?? []) {
    const kind = entry.kind;
    if (kind === "session" && !seen.has("five_hour")) {
      pushWindow(
        windows,
        "five_hour",
        CLAUDE_WINDOW_LABELS.five_hour,
        finiteOrUndefined(entry.percent),
        scopedResetsAtMs(entry.resets_at),
      );
      seen.add("five_hour");
      continue;
    }
    if (kind === "weekly_all" && !seen.has("seven_day")) {
      pushWindow(
        windows,
        "seven_day",
        CLAUDE_WINDOW_LABELS.seven_day,
        finiteOrUndefined(entry.percent),
        scopedResetsAtMs(entry.resets_at),
      );
      seen.add("seven_day");
      continue;
    }
    if (kind !== "weekly_scoped") continue;
    const name = entry.scope?.model?.display_name?.trim();
    if (!name) continue;
    pushWindow(
      windows,
      `model_scoped:${name}`,
      `Weekly (${name})`,
      finiteOrUndefined(entry.percent),
      scopedResetsAtMs(entry.resets_at),
    );
  }
  return windows;
}
