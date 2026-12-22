import type { Doc } from "@eva/backend";

export type Finding = NonNullable<Doc<"automationRuns">["findings"]>[number];
export type FindingSeverity = Finding["severity"];

export const SEVERITY_RANK: Record<FindingSeverity, number> = {
  critical: 3,
  high: 2,
  medium: 1,
  low: 0,
};

export function effectiveSeverity(finding: Finding): FindingSeverity {
  return finding.triage?.severity ?? finding.severity;
}

export function sortFindings(findings: ReadonlyArray<Finding>): Array<Finding> {
  return [...findings].sort(
    (a, b) =>
      SEVERITY_RANK[effectiveSeverity(b)] - SEVERITY_RANK[effectiveSeverity(a)],
  );
}

export const DUPLICATE_HINT_THRESHOLD = 0.7;

export function isLikelyDuplicate(finding: Finding): boolean {
  const triage = finding.triage;
  if (!triage || triage.duplicateOfSessionId === undefined) return false;
  return triage.duplicateProbability >= DUPLICATE_HINT_THRESHOLD;
}

export function defaultSelectedIds(
  findings: ReadonlyArray<Finding>,
): Set<string> {
  const ids = new Set<string>();
  for (const finding of findings) {
    if (finding.sessionId !== undefined) continue;
    if (isLikelyDuplicate(finding)) continue;
    const severity = effectiveSeverity(finding);
    if (severity === "high" || severity === "critical") ids.add(finding.id);
  }
  return ids;
}

export function isSelected(
  id: string,
  defaults: ReadonlySet<string>,
  overrides: ReadonlySet<string>,
): boolean {
  return defaults.has(id) !== overrides.has(id);
}

export function toggleOverride(
  overrides: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(overrides);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function overridesForSelectAll(
  selectableIds: ReadonlyArray<string>,
  defaults: ReadonlySet<string>,
): Set<string> {
  return new Set(selectableIds.filter((id) => !defaults.has(id)));
}

export function overridesForClear(
  selectableIds: ReadonlyArray<string>,
  defaults: ReadonlySet<string>,
): Set<string> {
  return new Set(selectableIds.filter((id) => defaults.has(id)));
}
