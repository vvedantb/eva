import { parseUsageLimitResetTime } from "@eva/backend";
import { USAGE_LIMIT_RESUME_PROMPT } from "./agentTurnLimits";
import {
  formatResetDistanceMs,
  formatUtilization,
  maxUtilization,
  reportedWindows,
  resetsInLabel,
  snapshotOf,
  toneForUtilization,
  type UsageAccountEntry,
  type UsageTone,
} from "./usageLimits";

interface RecoveryMessage {
  role: string;
  content: string;
  errorType?: string;
  isSystemAlert?: boolean;
}

export function isUsageLimitFailure(newest: RecoveryMessage | undefined): newest is RecoveryMessage {
  return newest !== undefined && newest.role === "assistant" && newest.isSystemAlert !== true && newest.errorType === "rate_limit";
}

export function usageLimitResetText(content: string): string | undefined {
  const match = /resets\s+.+?(?:\(UTC\)|UTC)/i.exec(content);
  if (match === null) return undefined;
  const text = match[0].trim();
  return text.length > 0 ? text : undefined;
}

export function usageLimitResetClock(content: string): string | undefined {
  const text = usageLimitResetText(content);
  if (text === undefined) return undefined;
  const clock = text
    .replace(/^resets\s+/i, "")
    .replaceAll(/[()]/g, "")
    .trim();
  return clock.length > 0 ? clock : undefined;
}

export function usageLimitRecoverySubtitle(content: string, now: number): string {
  const resetAt = parseUsageLimitResetTime(content);
  const resetText = usageLimitResetText(content);
  const resetClock = usageLimitResetClock(content);
  if (resetAt !== null && resetAt > now && resetClock !== undefined) {
    return `Resets in ${formatResetDistanceMs(resetAt - now)} (${resetClock})`;
  }
  if (resetText === undefined) return "Waiting for the window to reset will also work.";
  return `${resetText.charAt(0).toUpperCase()}${resetText.slice(1)}`;
}

export function resolveCredentialSourceLabel(
  providerAccountId: string | null | undefined,
  accounts: ReadonlyArray<{ id: string; label: string }>,
): string {
  if (!providerAccountId) return "Team";
  const account = accounts.find((entry) => entry.id === providerAccountId);
  const label = account?.label.trim();
  return label && label.length > 0 ? label : "Team";
}

export function usageLimitRecoveryTitle(currentLabel: string, providerLabel: string): string {
  const ownerLabel = currentLabel === "Team" ? "The team" : `${currentLabel}'s`;
  return `${ownerLabel} ${providerLabel} account is out of usage`;
}

export const USAGE_LIMIT_RETRY_HINT = "Retry on another account — same model and reasoning";
export const USAGE_LIMIT_WAKE_HINT = "Wake the sandbox to retry.";
export const USAGE_LIMIT_RETRY_FAILED = "Couldn't retry on that account";

export const USAGE_LIMIT_CANCEL_RESUME_FAILED = "Couldn't cancel auto-resume";

export function findAutoResumeMessage<Queued extends { content: string }>(
  queued: ReadonlyArray<Queued> | undefined,
): Queued | undefined {
  return queued?.find((message) => message.content === USAGE_LIMIT_RESUME_PROMPT);
}

export function usageLimitAutoResumeLabel(armed: boolean): string {
  return armed ? "Cancel auto-resume" : "Resume at reset";
}

export function usageLimitAutoResumeSubtitle(resumeAt: number): string {
  return `Resumes at ${new Date(resumeAt).toISOString().slice(11, 16)} UTC`;
}

export function usageLimitNoAccountCopy(providerLabel: string): string {
  return `No other ${providerLabel} account is shared with you. Ask a teammate to share theirs in Settings → Accounts, or wait for the reset.`;
}

export interface UsageLimitRetryCandidate<AccountId extends string = string> {
  key: string;
  name: string;
  accountId: AccountId | null;
  isOwn: boolean;
}

const TEAM_RETRY_KEY = "team";

interface RetryCandidateInput<AccountId extends string> {
  accounts: ReadonlyArray<{
    id: AccountId;
    provider: string;
    label: string;
    isOwn: boolean;
  }>;
  provider: string;
  currentAccountId: string | null;
}

export function usageLimitRetryCandidates<AccountId extends string>({
  accounts,
  provider,
  currentAccountId,
}: RetryCandidateInput<AccountId>): UsageLimitRetryCandidate<AccountId>[] {
  const personal = accounts.flatMap((account) => {
    if (account.provider !== provider) return [];
    if (account.id === currentAccountId) return [];
    return [{ key: account.id, name: account.label, accountId: account.id, isOwn: account.isOwn }];
  });
  if (currentAccountId === null) return personal;
  return [...personal, { key: TEAM_RETRY_KEY, name: "Team", accountId: null, isOwn: false }];
}

const AT_LIMIT_UTILIZATION = 95;

export interface UsageLimitHeadroom {
  name: string;
  ownership: string | undefined;
  utilization: number | undefined;
  usedLabel: string;
  tone: UsageTone;
  resetsLabel: string | undefined;
}

export function usageLimitHeadroom(
  candidate: Pick<UsageLimitRetryCandidate, "name" | "accountId" | "isOwn">,
  entry: UsageAccountEntry | undefined,
  now: number,
): UsageLimitHeadroom {
  const isTeam = candidate.accountId === null;
  const snapshot = entry === undefined ? undefined : snapshotOf(entry);
  const utilization = snapshot === undefined ? undefined : maxUtilization(snapshot, now);
  const tightest =
    snapshot === undefined || utilization === undefined
      ? undefined
      : reportedWindows(snapshot, now).find((window) => window.utilization === utilization);
  const atLimit = snapshot?.status === "rejected" || (utilization !== undefined && utilization >= AT_LIMIT_UTILIZATION);
  return {
    name: isTeam ? "Team account" : candidate.name,
    ownership: isTeam ? undefined : candidate.isOwn ? " · yours" : " · shared with you",
    utilization,
    usedLabel:
      utilization === undefined ? "No usage reading yet" : atLimit ? "At limit too" : `${formatUtilization(utilization)} used`,
    tone: atLimit ? "danger" : toneForUtilization(utilization ?? 0),
    resetsLabel: tightest?.resetsAt === undefined ? undefined : resetsInLabel(tightest.resetsAt, now),
  };
}

export const QUEUE_SWITCH_COPY = {
  title: "Send queued messages now?",
  confirm: "Switch and send",
  failed: "Couldn't send the queued messages",
};

export function queueSwitchAccountLabel(credentialLabel: string): string {
  return credentialLabel === "Team" ? "the Team account" : `${credentialLabel}'s account`;
}

export function queueSwitchDescription(heldCount: number, heldProviderLabel: string, pendingLabel: string): string {
  const prefix = heldProviderLabel === "" ? "" : `${heldProviderLabel} `;
  return `${heldCount} ${heldCount === 1 ? "message is" : "messages are"} waiting for the ${prefix}usage limit to reset. Switching to ${pendingLabel} sends ${heldCount === 1 ? "it" : "them"} now.`;
}

export function modelDisplayLabel(provider: string, providerName: string, optionLabel: string): string {
  if (provider === "codex") return optionLabel;
  return optionLabel.toLowerCase().startsWith(providerName.toLowerCase()) ? optionLabel : `${providerName} ${optionLabel}`;
}
