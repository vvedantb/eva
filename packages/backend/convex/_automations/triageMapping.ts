import { FINDING_SEVERITIES, type FindingSeverity } from "../_validators/enums";

export const SEVERITY_LEVELS = [
  "low: cosmetic, nit or style-only",
  "medium: real defect with limited impact or an easy workaround",
  "high: bug, data or security issue users will hit",
  "critical: data loss, security breach, outage or release blocker",
] as const;

export function severityFromScore(score: number): FindingSeverity {
  const rounded = Math.round(score);
  const index = Math.min(Math.max(rounded, 0), FINDING_SEVERITIES.length - 1);
  return FINDING_SEVERITIES[index];
}

export function duplicateOptionKey(numId: number): string {
  return `task-${numId}`;
}

export interface DuplicateCandidate<TId> {
  _id: TId;
  numId?: number;
  title: string;
}

export interface DuplicateVerdict<TId> {
  duplicateOfSessionId?: TId;
  duplicateOfNumId?: number;
  duplicateProbability: number;
}

export function duplicateFromChoice<TId>(
  choice: string,
  probabilities: Record<string, number>,
  tasks: ReadonlyArray<DuplicateCandidate<TId>>,
): DuplicateVerdict<TId> {
  if (choice === "none") return { duplicateProbability: 0 };
  const match = tasks.find(
    (task) =>
      task.numId !== undefined && duplicateOptionKey(task.numId) === choice,
  );
  if (!match || match.numId === undefined) return { duplicateProbability: 0 };
  return {
    duplicateOfSessionId: match._id,
    duplicateOfNumId: match.numId,
    duplicateProbability: probabilities[choice] ?? 0,
  };
}

export const MAX_TRIAGED_FINDINGS = 40;

export const TRIAGE_BATCH_SIZE = 5;

export const MAX_DUPLICATE_CANDIDATES = 120;
