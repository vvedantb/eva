import { getAIModelProvider, type api, type Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";

export type UsageAccountEntry = FunctionReturnType<
  typeof api.usageLimits.getForViewer
>[number];

export type UsageSnapshot = NonNullable<UsageAccountEntry["reading"]> & {
  providerAccountId?: UsageAccountEntry["providerAccountId"];
  accountLabel?: UsageAccountEntry["accountLabel"];
};

export type UsageWindow = NonNullable<UsageSnapshot["windows"]>[number];

export function snapshotOf(
  entry: UsageAccountEntry,
): UsageSnapshot | undefined {
  const reading = entry.reading;
  if (reading === null) return undefined;
  return {
    ...reading,
    providerAccountId: entry.providerAccountId,
    accountLabel: entry.accountLabel,
  };
}

export function snapshotsOf(
  entries: readonly UsageAccountEntry[],
): UsageSnapshot[] {
  return entries.flatMap((entry) => {
    const snapshot = snapshotOf(entry);
    return snapshot === undefined ? [] : [snapshot];
  });
}

export interface UsageAccountScope {
  providerAccountId: Id<"userProviderAccounts"> | null;
  accountLabel: string;
}

export function claudeUsageAccountScope(
  model: string | null | undefined,
  scope: UsageAccountScope,
): UsageAccountScope | undefined {
  if (getAIModelProvider(model) !== "claude") return undefined;
  return scope;
}

const WARNING_UTILIZATION = 80;
const DANGER_UTILIZATION = 95;
const USAGE_READING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type UsageTone = "neutral" | "warning" | "danger";

const TONE_ORDER: UsageTone[] = ["neutral", "warning", "danger"];

export function toneForUtilization(utilization: number): UsageTone {
  if (utilization >= DANGER_UTILIZATION) return "danger";
  if (utilization >= WARNING_UTILIZATION) return "warning";
  return "neutral";
}

function toneForStatus(status: UsageSnapshot["status"]): UsageTone {
  if (status === "rejected") return "danger";
  if (status === "allowed_warning") return "warning";
  return "neutral";
}

export function worseTone(a: UsageTone, b: UsageTone): UsageTone {
  return TONE_ORDER.indexOf(a) >= TONE_ORDER.indexOf(b) ? a : b;
}

export function reportedWindows(
  snapshot: UsageSnapshot,
  now: number,
): UsageWindow[] {
  return (snapshot.windows ?? []).filter(
    (window) =>
      window.utilization !== undefined &&
      (window.resetsAt === undefined || window.resetsAt > now),
  );
}

const SPEND_METER_WINDOW_KEYS: ReadonlySet<string> = new Set([
  "overage",
  "seven_day_overage_included",
]);

export function maxUtilization(
  snapshot: UsageSnapshot,
  now: number,
): number | undefined {
  const utilizations = reportedWindows(snapshot, now)
    .filter((window) => !SPEND_METER_WINDOW_KEYS.has(window.key))
    .map((window) => window.utilization ?? 0);
  return utilizations.length === 0 ? undefined : Math.max(...utilizations);
}

function activeUsageStatus(
  snapshot: UsageSnapshot,
  now: number,
): UsageSnapshot["status"] {
  const windows = snapshot.windows ?? [];
  if (windows.length === 0) return snapshot.status;
  const hasUnexpiredWindow = windows.some(
    (window) => window.resetsAt === undefined || window.resetsAt > now,
  );
  return hasUnexpiredWindow ? snapshot.status : undefined;
}

export function formatUtilization(utilization: number): string {
  return `${Math.round(utilization)}%`;
}

const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

export function formatResetDistanceMs(ms: number): string {
  const totalMinutes = Math.ceil(ms / MINUTE_MS);
  if (totalMinutes < MINUTES_PER_HOUR) return `${totalMinutes}m`;
  if (totalMinutes < MINUTES_PER_DAY) {
    const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
    const minutes = totalMinutes % MINUTES_PER_HOUR;
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  const totalHours = Math.ceil(totalMinutes / MINUTES_PER_HOUR);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

export function resetsInLabel(resetsAt: number, now: number): string {
  const remaining = resetsAt - now;
  return remaining <= 0
    ? "resets now"
    : `resets in ${formatResetDistanceMs(remaining)}`;
}

export interface ChipSummary {
  label: string;
  utilization?: number;
  tone: UsageTone;
}

export function scopedWeeklyNameForModel(
  model: string | null | undefined,
): string | undefined {
  if (!model) return undefined;
  const lower = model.toLowerCase();
  if (lower.includes("fable")) return "Fable";
  if (lower.includes("opus")) return "Opus";
  if (lower.includes("sonnet")) return "Sonnet";
  return undefined;
}

function windowMatchesScopedName(windowKey: string, name: string): boolean {
  if (name === "Opus" && windowKey === "seven_day_opus") return true;
  if (name === "Sonnet" && windowKey === "seven_day_sonnet") return true;
  if (!windowKey.startsWith("model_scoped:")) return false;
  const scoped = windowKey.slice("model_scoped:".length);
  return (
    scoped === name ||
    scoped.startsWith(`${name} `) ||
    scoped.toLowerCase() === name.toLowerCase()
  );
}

export function chipSummaryForActive(
  rows: readonly UsageSnapshot[],
  now: number,
  model: string | null | undefined,
): ChipSummary | undefined {
  const scopedName = scopedWeeklyNameForModel(model);
  if (scopedName) {
    let match: { utilization: number; tone: UsageTone } | undefined;
    for (const row of rows) {
      if (now - row.capturedAt > USAGE_READING_MAX_AGE_MS) continue;
      for (const window of reportedWindows(row, now)) {
        if (window.utilization === undefined) continue;
        if (!windowMatchesScopedName(window.key, scopedName)) continue;
        if (match === undefined || window.utilization > match.utilization) {
          match = {
            utilization: window.utilization,
            tone: worseTone(
              toneForStatus(activeUsageStatus(row, now)),
              toneForUtilization(window.utilization),
            ),
          };
        }
      }
    }
    if (match) {
      return {
        label: formatUtilization(match.utilization),
        utilization: match.utilization,
        tone: match.tone,
      };
    }
  }
  return chipSummary(rows, now);
}

export function chipSummary(
  rows: readonly UsageSnapshot[],
  now: number,
): ChipSummary | undefined {
  let tightest: number | undefined;
  let tone: UsageTone = "neutral";
  for (const row of rows) {
    if (now - row.capturedAt > USAGE_READING_MAX_AGE_MS) continue;
    tone = worseTone(tone, toneForStatus(activeUsageStatus(row, now)));
    const utilization = maxUtilization(row, now);
    if (utilization === undefined) continue;
    if (tightest === undefined || utilization > tightest) {
      tightest = utilization;
    }
    tone = worseTone(tone, toneForUtilization(utilization));
  }
  if (tightest !== undefined) {
    return { label: formatUtilization(tightest), utilization: tightest, tone };
  }
  const flagged = rows.find(
    (row) =>
      now - row.capturedAt <= USAGE_READING_MAX_AGE_MS &&
      toneForStatus(activeUsageStatus(row, now)) !== "neutral",
  );
  if (!flagged) return undefined;
  return {
    label: flagged.status === "rejected" ? "Limit reached" : "Near limit",
    tone: toneForStatus(activeUsageStatus(flagged, now)),
  };
}

export function usageRowsForAccount<Row extends { providerAccountId?: string }>(
  rows: readonly Row[],
  scope: { providerAccountId: string | null } | undefined,
): Row[] {
  if (!scope) return [...rows];
  const providerAccountId = scope.providerAccountId ?? undefined;
  return rows.filter((row) => row.providerAccountId === providerAccountId);
}

type UsageProvider = UsageSnapshot["provider"];

const PROVIDER_LABELS: Record<UsageProvider, string> = { claude: "Claude" };

export function providerHeading(snapshot: UsageSnapshot): string {
  const provider = PROVIDER_LABELS[snapshot.provider];
  const plan = snapshot.subscriptionType;
  if (!plan) return provider;
  return `${provider} · ${plan.charAt(0).toUpperCase()}${plan.slice(1)} plan`;
}

export function newestCapturedAt(
  rows: readonly UsageSnapshot[],
): number | undefined {
  return rows.reduce<number | undefined>(
    (newest, row) =>
      newest === undefined || row.capturedAt > newest ? row.capturedAt : newest,
    undefined,
  );
}

function freshestReading(
  rows: readonly UsageSnapshot[],
  now: number,
): UsageSnapshot | undefined {
  let freshest: UsageSnapshot | undefined;
  for (const row of rows) {
    if (now - row.capturedAt > USAGE_READING_MAX_AGE_MS) continue;
    if (freshest === undefined || row.capturedAt > freshest.capturedAt) {
      freshest = row;
    }
  }
  return freshest;
}

export function emptyAccountUsageCopy(
  rows: readonly UsageSnapshot[],
  now: number,
): string {
  const freshest = freshestReading(rows, now);
  if (!freshest) return "No plan usage has been reported for this account yet.";
  switch (freshest.completeness) {
    case "complete":
      return "Claude isn't reporting plan rate limits for this account.";
    case "refused":
      return "Claude declined to report plan rate limits for this account.";
    case "partial":
    default:
      return "Plan usage for this account hasn't been fully reported yet.";
  }
}

export type UsageRefreshOutcome = FunctionReturnType<typeof api.usageLimitsActions.refreshAll>["results"][number];

const REFRESH_FAILURE_COPY: Record<string, string> = {
  "no-token": "This account has no Claude OAuth token connected.",
  unauthorized: "Claude rejected the token. Reconnect the account in Settings.",
  unavailable: "Claude isn't reporting plan rate limits for this account.",
  network: "Couldn't reach Claude. Try again.",
  "rate-limited": "Claude rate-limited the usage lookup. Try again in a moment.",
};

export const USAGE_REFRESH_FAILED = "Couldn't refresh plan usage.";

export function usageRefreshFailure(result: UsageRefreshOutcome): string | null {
  if (result.ok) return null;
  return `${result.accountLabel}: ${REFRESH_FAILURE_COPY[result.reason ?? ""] ?? USAGE_REFRESH_FAILED}`;
}
