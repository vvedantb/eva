import type { z } from "zod";
import type { booleanQuestion } from "../_jev/schema";
import type { scopeCheckValidator } from "../_validators/shapes";
import type { Infer } from "convex/values";
import type { ChangeKind } from "./describe";
import { clipToLineBoundary, type DiffHunk } from "./hunks";

export const MAX_JUDGED_HUNKS = 60;
export const SCOPE_BATCH_SIZE = 6;
export const MAX_FLAGGED_HUNKS = 20;
export const FLAG_THRESHOLD = 0.5;
export const MENTION_THRESHOLD = 0.5;
/**
 * Largest whole diff Jev takes at its default context. The gateway answered a
 * 41k-character state (16.7k input tokens) but failed a 77k one, repeatably:
 * Jev's default limit is about 32k tokens.
 */
export const STANDARD_DIFF_CHARS = 30_000;
/**
 * Whole-diff budget with `longContext` on (262k tokens). Kept well under that
 * ceiling because TypeSafe reports long contexts make answers less reliable;
 * this still covers every turn that is not a mass rename or a vendored bundle.
 */
export const MAX_OVERALL_DIFF_CHARS = 180_000;
export const MAX_PROMPT_CHARS = 8_000;

type BooleanQuestion = z.input<typeof booleanQuestion>;

export const HUNK_QUESTIONS = {
  requested: {
    type: "boolean",
    instructions:
      "Did the user's prompt ask for this specific code change, either directly or as an obvious, necessary part of what was requested?",
    criteria: {
      true: "The prompt names this change, or delivering what the prompt asked for cannot be done without it.",
      false:
        "The prompt never mentions this change and the requested work could ship without it: an unrelated refactor, rename, reformat, icon or copy swap, dependency bump, or an extra feature the user did not ask for.",
    },
  },
  necessary: {
    type: "boolean",
    instructions:
      "Is this change required for a change the prompt did ask for to compile, run or behave correctly?",
    criteria: {
      true: "Removing this hunk would break or leave incomplete something the prompt asked for (an import, type, call-site update, test fixture).",
      false:
        "Removing this hunk would not affect anything the prompt asked for.",
    },
  },
} satisfies Record<string, BooleanQuestion>;

export const OVERALL_QUESTION = {
  unrequested: {
    type: "boolean",
    instructions:
      "Does this diff contain code changes the user's prompt did not ask for?",
    criteria: {
      true: "At least one change is neither requested by the prompt nor required to deliver what was requested.",
      false:
        "Every change is either requested by the prompt or required to deliver what was requested.",
    },
  },
} satisfies Record<string, BooleanQuestion>;

type ScopeCheck = Infer<typeof scopeCheckValidator>;

export interface JudgedHunk {
  file: string;
  header: string;
  requested: number;
  necessary: number;
  kind?: ChangeKind;
  summary?: string;
  surface?: string;
}

export function isFlagged(hunk: JudgedHunk): boolean {
  return hunk.requested < FLAG_THRESHOLD && hunk.necessary < FLAG_THRESHOLD;
}

export function selectFlagged(judged: readonly JudgedHunk[]): JudgedHunk[] {
  return judged
    .filter(isFlagged)
    .toSorted((left, right) => left.requested - right.requested)
    .slice(0, MAX_FLAGGED_HUNKS);
}

export function hunkKey(hunk: { file: string; header: string }): string {
  return `${hunk.file} ${hunk.header}`;
}

export function clipPrompt(prompt: string): string {
  return prompt.slice(0, MAX_PROMPT_CHARS);
}

export function buildOverallDiff(hunks: readonly DiffHunk[]): {
  text: string;
  clipped: boolean;
  longContext: boolean;
} {
  const lines: string[] = [];
  let currentFile: string | null = null;
  for (const hunk of hunks) {
    if (hunk.file !== currentFile) {
      lines.push(`--- ${hunk.file}`);
      currentFile = hunk.file;
    }
    lines.push(hunk.header, hunk.body);
  }
  const clipped = clipToLineBoundary(lines.join("\n"), MAX_OVERALL_DIFF_CHARS);
  return {
    ...clipped,
    longContext: clipped.text.length > STANDARD_DIFF_CHARS,
  };
}

export function summariseScopeCheck(args: {
  unrequestedProbability: number | null;
  judged: JudgedHunk[];
  totalHunks: number;
  diffTruncated: boolean;
  evaluatedAt: number;
  mentioned?: ReadonlyMap<string, number>;
  visible?: ReadonlyMap<string, number>;
  screenshots?: ScopeCheck["screenshots"];
}): ScopeCheck {
  const mentioned = args.mentioned ?? new Map<string, number>();
  const visible = args.visible ?? new Map<string, number>();
  const flagged = selectFlagged(args.judged).map((hunk) => {
    const row: ScopeCheck["flagged"][number] = {
      file: hunk.file,
      header: hunk.header,
      requested: hunk.requested,
      necessary: hunk.necessary,
    };
    if (hunk.kind !== undefined) row.kind = hunk.kind;
    if (hunk.summary !== undefined) row.summary = hunk.summary;
    if (hunk.surface !== undefined) row.surface = hunk.surface;
    const mention = mentioned.get(hunkKey(hunk));
    if (mention !== undefined) row.mentioned = mention;
    const seen = visible.get(hunkKey(hunk));
    if (seen !== undefined) row.visible = seen;
    return row;
  });

  const worstHunk = args.judged.reduce(
    (worst, hunk) => Math.max(worst, 1 - hunk.requested),
    0,
  );

  return {
    unrequestedProbability: args.unrequestedProbability ?? worstHunk,
    totalHunks: args.totalHunks,
    judgedHunks: args.judged.length,
    flagged,
    partial: args.diffTruncated || args.totalHunks > args.judged.length,
    evaluatedAt: args.evaluatedAt,
    ...(args.screenshots === undefined
      ? {}
      : { screenshots: args.screenshots }),
  };
}
