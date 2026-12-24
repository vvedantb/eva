import { z } from "zod";

/**
 * Joins the serialized step lists that the backend stores apart: the finished
 * chunks, oldest first, then the steps after them.
 */
export function joinActivity(chunks: readonly string[], tail: string): string {
  if (chunks.length === 0) return tail;
  const inner = [...chunks, tail]
    .map((list) => list.slice(1, -1))
    .filter((list) => list !== "");
  return `[${inner.join(",")}]`;
}

const RECENT_STEP_COUNT = 8;
const STEP_DETAIL_CHAR_LIMIT = 200;

const stepsSchema = z.array(
  z.object({
    label: z.string(),
    status: z.string().optional(),
    detail: z.string().optional(),
    path: z.string().optional(),
    command: z.string().optional(),
    isError: z.boolean().optional(),
  }),
);

export type RecentActivity = {
  stepCount: number;
  recentSteps: { label: string; detail?: string; status?: string; isError?: boolean }[];
};

function clip(text: string): string {
  return text.length > STEP_DETAIL_CHAR_LIMIT ? `${text.slice(0, STEP_DETAIL_CHAR_LIMIT)}…` : text;
}

function readSteps(activity: string): z.infer<typeof stepsSchema> {
  try {
    return stepsSchema.parse(JSON.parse(activity));
  } catch {
    return [{ label: clip(activity) }];
  }
}

/**
 * The newest steps of a live step list, short enough for another agent to
 * read. Step output is left out: a long turn's full list runs to hundreds of
 * thousands of characters.
 */
export function recentActivity(activity: string): RecentActivity | undefined {
  if (activity.trim() === "") return undefined;
  const steps = readSteps(activity);
  return {
    stepCount: steps.length,
    recentSteps: steps.slice(-RECENT_STEP_COUNT).map((step) => {
      const detail = step.detail || step.path || step.command;
      return {
        label: step.label,
        ...(detail ? { detail: clip(detail) } : {}),
        ...(step.status ? { status: step.status } : {}),
        ...(step.isError ? { isError: true } : {}),
      };
    }),
  };
}
