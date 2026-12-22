import type { z } from "zod";
import { MAX_IMAGES, type booleanQuestion } from "../_jev/schema";
import { hunkKey, type JudgedHunk } from "./verdict";

type BooleanQuestion = z.input<typeof booleanQuestion>;

export const MAX_SCREENSHOTS = MAX_IMAGES;
export const VISIBLE_THRESHOLD = 0.5;

export function isScreenshotType(contentType: string | undefined): boolean {
  return contentType === "image/png" || contentType === "image/jpeg";
}

export function screenshotName(index: number): string {
  return `screenshot_${index + 1}`;
}

function citeAll(names: readonly string[]): string {
  return names.map((name) => `\`${name}\``).join(", ");
}

export function buildVisualQuestions(
  names: readonly string[],
  flagged: readonly JudgedHunk[],
): {
  questions: Record<string, BooleanQuestion>;
  hunkByQuestion: Map<string, string>;
} {
  const cited = citeAll(names);
  const questions: Record<string, BooleanQuestion> = {
    shows_request: {
      type: "boolean",
      instructions: `Do the screenshots (${cited}) show the result the user's prompt asked for?`,
      criteria: {
        true: "At least one screenshot shows the screen, element or behaviour the prompt asked to build or change.",
        false:
          "None of the screenshots shows what the prompt asked for: they show a different screen, an error, a loading state or an empty page.",
      },
    },
  };
  const hunkByQuestion = new Map<string, string>();
  flagged.forEach((hunk, index) => {
    if (hunk.kind === undefined || hunk.kind === "internal") return;
    const id = `visible_${index}`;
    questions[id] = {
      type: "boolean",
      instructions: `Is this change visible in any of the screenshots (${cited})? Change: ${hunk.summary ?? hunk.header}${hunk.surface ? ` in ${hunk.surface}` : ""}.`,
      criteria: {
        true: "A screenshot shows the element this change affects, in its changed form.",
        false: "No screenshot shows the element this change affects.",
      },
    };
    hunkByQuestion.set(id, hunkKey(hunk));
  });
  return { questions, hunkByQuestion };
}
