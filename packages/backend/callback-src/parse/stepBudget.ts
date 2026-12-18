import type { ProgressStep } from "../types.js";

export const STEP_FIELD_CAPS = {
  command: 600,
  commandDetail: 300,
  output: 1200,
  editSide: 1000,
  editsMax: 4,
  filesMax: 10,
  contentPreview: 1000,
  reasoning: 6000,
  response: 4000,
  jsonBytes: 600 * 1024,
} as const;

export function headCap(
  text: string,
  max: number,
): { text: string; truncated: boolean } {
  if (text.length <= max) {
    return { text, truncated: false };
  }
  return { text: text.slice(0, max), truncated: true };
}

export function tailCap(
  text: string,
  max: number,
): { text: string; truncated: boolean } {
  if (text.length <= max) {
    return { text, truncated: false };
  }
  return { text: text.slice(text.length - max), truncated: true };
}

const HEAVY_FIELDS = ["output", "edits", "files", "contentPreview"] as const;

type HeavyField = (typeof HEAVY_FIELDS)[number];

function stripHeavyField(step: ProgressStep, field: HeavyField): boolean {
  if (field === "output" && step.output !== undefined) {
    delete step.output;
    return true;
  }
  if (field === "edits" && step.edits !== undefined) {
    delete step.edits;
    return true;
  }
  if (field === "files" && step.files !== undefined) {
    delete step.files;
    return true;
  }
  if (field === "contentPreview" && step.contentPreview !== undefined) {
    delete step.contentPreview;
    return true;
  }
  return false;
}

function isSubagentText(step: ProgressStep): boolean {
  return step.type === "response" && step.parentToolUseId !== undefined;
}

export function enforceStepBudget(steps: ProgressStep[]): ProgressStep[] {
  let encoded = JSON.stringify(steps);
  if (encoded.length <= STEP_FIELD_CAPS.jsonBytes) {
    return steps;
  }

  for (const step of steps) {
    if (encoded.length <= STEP_FIELD_CAPS.jsonBytes) {
      return steps;
    }
    if (isSubagentText(step) && stripHeavyField(step, "output")) {
      encoded = JSON.stringify(steps);
    }
  }

  for (const field of HEAVY_FIELDS) {
    for (const step of steps) {
      if (encoded.length <= STEP_FIELD_CAPS.jsonBytes) {
        return steps;
      }
      if (stripHeavyField(step, field)) {
        encoded = JSON.stringify(steps);
      }
    }
  }

  return steps;
}

export function serializeSteps(steps: ProgressStep[]): string {
  return JSON.stringify(enforceStepBudget(steps));
}

export function serializeFinalSteps(
  steps: ProgressStep[],
  finalText: string,
): string {
  const final = finalText.trim();
  const kept = final
    ? steps.filter((step) => {
        if (step.type !== "response" || step.parentToolUseId !== undefined) {
          return true;
        }
        const detail = (step.detail ?? "").trim();
        return !final.includes(detail) && !detail.startsWith(final);
      })
    : steps;
  return serializeSteps(kept);
}
