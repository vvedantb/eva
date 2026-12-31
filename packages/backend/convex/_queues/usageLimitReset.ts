import { getAIModelProvider, normalizeAIModel } from "../_validators/aiModels";

export function parseUsageLimitResetTime(errorMsg: string): number | null {
  const resetMatch = errorMsg.match(
    /resets\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*\(?\s*UTC\s*\)?/i,
  );
  if (!resetMatch) return null;

  const hourRaw = parseInt(resetMatch[1], 10);
  const minutes = resetMatch[2] ? parseInt(resetMatch[2], 10) : 0;
  const ampm = resetMatch[3]?.toLowerCase();

  let hour24: number;
  if (ampm) {
    if (ampm === "pm" && hourRaw !== 12) {
      hour24 = hourRaw + 12;
    } else if (ampm === "am" && hourRaw === 12) {
      hour24 = 0;
    } else {
      hour24 = hourRaw;
    }
  } else {
    hour24 = hourRaw;
  }

  const now = new Date();
  const resetDate = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      hour24,
      minutes,
      0,
      0,
    ),
  );

  const passedMs = now.getTime() - resetDate.getTime();
  if (passedMs >= JUST_PASSED_RESET_MS) {
    resetDate.setUTCDate(resetDate.getUTCDate() + 1);
  } else if (passedMs >= 0) {
    return now.getTime() + RESET_MARGIN_MS;
  }

  return resetDate.getTime() + RESET_MARGIN_MS;
}

const RESET_MARGIN_MS = 2 * 60 * 1000;
const JUST_PASSED_RESET_MS = 60 * 60 * 1000;

const USAGE_LIMIT_FALLBACK_RESET_MS = 60 * 60 * 1000;

export function usageLimitResetAt(errorMsg: string, now: number): number {
  return (
    parseUsageLimitResetTime(errorMsg) ?? now + USAGE_LIMIT_FALLBACK_RESET_MS
  );
}

export const USAGE_LIMIT_QUEUE_RESUME_DELAY_MS = 60 * 1000;

const TEAM_CREDENTIAL_LABEL = "Team";

export interface UsageLimitHold {
  resumeAt: number;
  model: string | undefined;
  accountId: string | null | undefined;
}

interface HoldScanRow {
  role: string;
  isSystemAlert?: boolean;
  errorType?: string;
  limitResetAt?: number;
  model?: string;
  credentialSourceLabel?: string;
  credentialAccountId?: string;
}

type HoldScan =
  | { kind: "findingFailure" }
  | { kind: "findingPrompt"; resumeAt: number }
  | { kind: "decided"; hold: UsageLimitHold | null };

const HOLD_SCAN_START: HoldScan = { kind: "findingFailure" };

function scanHoldRow(scan: HoldScan, message: HoldScanRow, now: number): HoldScan {
  if (scan.kind === "decided" || message.isSystemAlert === true) return scan;
  if (scan.kind === "findingFailure") {
    const waitsBehindFailure = message.role === "user";
    if (waitsBehindFailure) return scan;
    if (
      message.role !== "assistant" ||
      message.errorType !== "rate_limit" ||
      message.limitResetAt === undefined
    ) {
      return { kind: "decided", hold: null };
    }
    const resumeAt = message.limitResetAt + USAGE_LIMIT_QUEUE_RESUME_DELAY_MS;
    return resumeAt <= now
      ? { kind: "decided", hold: null }
      : { kind: "findingPrompt", resumeAt };
  }
  if (message.role !== "user") return { kind: "decided", hold: holdAtEnd(scan) };
  return {
    kind: "decided",
    hold: {
      resumeAt: scan.resumeAt,
      model: message.model,
      accountId:
        message.credentialAccountId ??
        (message.credentialSourceLabel === TEAM_CREDENTIAL_LABEL ? null : undefined),
    },
  };
}

function holdAtEnd(scan: HoldScan): UsageLimitHold | null {
  switch (scan.kind) {
    case "findingFailure":
      return null;
    case "findingPrompt":
      return { resumeAt: scan.resumeAt, model: undefined, accountId: undefined };
    case "decided":
      return scan.hold;
  }
}

export function findUsageLimitHold(
  messagesNewestFirst: ReadonlyArray<HoldScanRow>,
  now: number,
): UsageLimitHold | null {
  let scan = HOLD_SCAN_START;
  for (const message of messagesNewestFirst) {
    scan = scanHoldRow(scan, message, now);
    if (scan.kind === "decided") break;
  }
  return holdAtEnd(scan);
}

/** `findUsageLimitHold` over a lazy scan: reads no row past the one that decides. */
export async function readUsageLimitHold(
  messagesNewestFirst: AsyncIterable<HoldScanRow>,
  now: number,
): Promise<UsageLimitHold | null> {
  let scan = HOLD_SCAN_START;
  for await (const message of messagesNewestFirst) {
    scan = scanHoldRow(scan, message, now);
    if (scan.kind === "decided") break;
  }
  return holdAtEnd(scan);
}

export function isHeldByUsageLimit(
  hold: UsageLimitHold | null,
  model: string,
  accountId: string | null,
): boolean {
  if (hold === null) return false;
  if (
    hold.model !== undefined &&
    getAIModelProvider(normalizeAIModel(hold.model)) !==
      getAIModelProvider(normalizeAIModel(model))
  ) {
    return false;
  }
  return hold.accountId === undefined || hold.accountId === accountId;
}
