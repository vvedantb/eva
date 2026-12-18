import type { Doc } from "@eva/backend";

export type ScopeCheck = NonNullable<Doc<"messages">["scopeCheck"]>;
export type ScopeCheckHunk = ScopeCheck["flagged"][number];
export type ScopeCheckTone = "clear" | "review" | "flagged";

export const SCOPE_REVIEW_THRESHOLD = 0.35;
export const SCOPE_FLAGGED_THRESHOLD = 0.65;
export const MENTION_THRESHOLD = 0.5;
export const VISIBLE_THRESHOLD = 0.5;
export const SHOWS_REQUEST_THRESHOLD = 0.5;

export function unmentionedHunks(check: ScopeCheck): ScopeCheckHunk[] {
  return check.flagged.filter(
    (hunk) =>
      hunk.mentioned !== undefined && hunk.mentioned < MENTION_THRESHOLD,
  );
}

export function scopeCheckTone(check: ScopeCheck): ScopeCheckTone {
  if (
    check.unrequestedProbability >= SCOPE_FLAGGED_THRESHOLD ||
    check.flagged.length > 0
  ) {
    return "flagged";
  }
  if (check.unrequestedProbability >= SCOPE_REVIEW_THRESHOLD) {
    return "review";
  }
  return "clear";
}

export function scopeCheckLabel(check: ScopeCheck): string {
  const tone = scopeCheckTone(check);
  if (tone === "clear") {
    return "In scope";
  }
  const unmentioned = unmentionedHunks(check).length;
  if (unmentioned > 0) {
    return `${unmentioned} change${unmentioned === 1 ? "" : "s"} not mentioned`;
  }
  if (tone === "review") {
    return "Check scope";
  }
  const count = check.flagged.length;
  if (count === 0) {
    return "Likely off scope";
  }
  return `${count} unrequested change${count === 1 ? "" : "s"}`;
}

export function formatPercent(probability: number): string {
  return `${Math.round(probability * 100)}%`;
}

export function hunkUnrequestedProbability(hunk: ScopeCheckHunk): number {
  return 1 - hunk.requested;
}

export function isUnmentioned(hunk: ScopeCheckHunk): boolean {
  return hunk.mentioned !== undefined && hunk.mentioned < MENTION_THRESHOLD;
}

export function isVisibleInScreenshot(hunk: ScopeCheckHunk): boolean {
  return hunk.visible !== undefined && hunk.visible >= VISIBLE_THRESHOLD;
}

export function hunkNotes(hunk: ScopeCheckHunk): string {
  return [
    isUnmentioned(hunk) ? "not mentioned in the reply" : null,
    isVisibleInScreenshot(hunk) ? "visible in a screenshot" : null,
  ]
    .filter((note) => note !== null)
    .map((note) => ` · ${note}`)
    .join("");
}

export function scopeCheckCoverage(check: ScopeCheck): string {
  const parts = [`${check.judgedHunks} of ${check.totalHunks} changes judged`];
  if (check.partial) parts.push("diff clipped");
  const checked = check.screenshots?.checked ?? 0;
  if (checked > 0) {
    parts.push(`${checked} screenshot${checked === 1 ? "" : "s"} checked`);
  }
  return parts.join(" · ");
}

export function screenshotsMissRequest(check: ScopeCheck): boolean {
  const showsRequest = check.screenshots?.showsRequest;
  return showsRequest !== undefined && showsRequest < SHOWS_REQUEST_THRESHOLD;
}

export function hunkHeadline(hunk: ScopeCheckHunk): string {
  return hunk.summary ?? hunk.header;
}

export function hunkLocation(hunk: ScopeCheckHunk): string {
  return hunk.surface ?? hunk.file;
}
