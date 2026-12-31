import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { isCompactionStep } from "@eva/shared/contextCompaction";
import { z } from "zod";

const activityStepSchema = z
  .object({
    type: z.string().optional(),
    output: z
      .object({
        text: z.string(),
        exitCode: z.number().optional(),
        truncated: z.boolean().optional(),
      })
      .optional(),
    edits: z
      .array(z.object({ oldText: z.string(), newText: z.string() }))
      .optional(),
    contentPreview: z.string().optional(),
    toolUseId: z.string().nullish(),
    parentToolUseId: z.string().nullish(),
  })
  .passthrough();

const activityStepsSchema = z.array(activityStepSchema);
type StoredStep = z.infer<typeof activityStepSchema>;

const KEEPS_OUTPUT = "subtask";

/**
 * The log fields one transcript row ships. A finished turn draws only "Worked
 * for …", its question cards and, in messaging-style chat, the agent's notes
 * (with the steers that place them) until a reader opens it, so its other steps
 * stay behind (`stepsFolded`) and `activityLogById` serves them on open.
 * `showsSteps`: the reader's layout draws every step, so nothing folds.
 */
export function transcriptLogFields(
  message: { activityLog?: string; finishedAt?: number },
  showsSteps: boolean,
): { activityLog?: string; stepsFolded?: true } {
  const { activityLog, finishedAt } = message;
  if (!activityLog) return { activityLog };
  const steps = parseSteps(activityLog);
  if (!steps) return { activityLog };
  if (finishedAt && !showsSteps && closedTurnLooksTheSame(steps)) {
    return { activityLog: JSON.stringify(stepsAFoldKeeps(steps)), stepsFolded: true };
  }
  return { activityLog: trimSteps(steps) ?? activityLog };
}

function closedTurnLooksTheSame(steps: StoredStep[]): boolean {
  const everyStepIsTyped = steps.every((step) => step.type !== undefined);
  const isPlainTextReply = steps.every((step) => step.type === "response");
  const drawsWorkedFor = steps.some(
    (step) =>
      !step.parentToolUseId &&
      step.type !== "thinking" &&
      step.type !== "question",
  );
  return everyStepIsTyped && !isPlainTextReply && drawsWorkedFor;
}

function stepsAFoldKeeps(steps: StoredStep[]): object[] {
  const agentsWithRow = new Set(
    steps.flatMap((step) => (step.type === "subtask" && step.toolUseId ? [step.toolUseId] : [])),
  );
  return steps.flatMap((step): object[] => {
    if (step.type === "question" || step.type === "steer" || isCompactionStep(step)) return [step];
    if (step.type === "response" && !step.parentToolUseId) return [step];
    if (step.type === "subtask") {
      const { output: _output, edits: _edits, contentPreview: _preview, ...row } = step;
      return [row];
    }
    const agentId = step.parentToolUseId;
    if (!agentId || agentsWithRow.has(agentId)) return [];
    agentsWithRow.add(agentId);
    const { type, label, status } = step;
    const standInForEarlierAgent = { type, label, status, parentToolUseId: agentId };
    return [standInForEarlierAgent];
  });
}

export function trimActivityLogForTranscript(
  activityLog: string | undefined,
): string | undefined {
  if (!activityLog) return activityLog;
  const steps = parseSteps(activityLog);
  return (steps && trimSteps(steps)) ?? activityLog;
}

function trimSteps(stored: StoredStep[]): string | undefined {
  const steps: StoredStep[] = [];
  let trimmedAny = false;
  for (const step of stored) {
    const dropsOutput = step.output !== undefined && step.type !== KEEPS_OUTPUT;
    if (!dropsOutput && !step.edits && !step.contentPreview) {
      steps.push(step);
      continue;
    }
    trimmedAny = true;
    const trimmed = Object.assign({}, step, { hasHiddenDetail: true });
    if (dropsOutput) delete trimmed.output;
    delete trimmed.edits;
    delete trimmed.contentPreview;
    steps.push(trimmed);
  }

  return trimmedAny ? JSON.stringify(steps) : undefined;
}

function parseSteps(activityLog: string): StoredStep[] | null {
  try {
    return activityStepsSchema.safeParse(JSON.parse(activityLog)).data ?? null;
  } catch {
    return null;
  }
}

type StoredActivity = Pick<Doc<"messages">, "activityLog" | "foldedActivity" | "finishedAt">;

export function lostActivityContext(message: StoredActivity): boolean {
  const log = message.activityLog;
  return message.foldedActivity?.contextLost === true ||
    Boolean(log?.includes("Context compacted") || log?.includes("Earlier context lost"));
}

/**
 * Only move detail that the default transcript would already hide. Keep small,
 * unfinished and unrecognized logs inline, including pre-split messages.
 */
export async function storeActivity(
  db: DatabaseWriter,
  message: StoredActivity,
  activityLog: string | undefined,
  finishedAt = message.finishedAt,
): Promise<Pick<StoredActivity, "activityLog" | "foldedActivity">> {
  if (activityLog === undefined) return {};
  if (message.foldedActivity) await db.delete(message.foldedActivity.id);
  if (finishedAt && activityLog.length >= 2048) {
    const summary = transcriptLogFields({ activityLog, finishedAt }, false);
    if (summary.stepsFolded && summary.activityLog !== undefined &&
        activityLog.length - summary.activityLog.length >= 1024) {
      const id = await db.insert("messageActivityLogs", { log: activityLog });
      return {
        activityLog: summary.activityLog,
        foldedActivity: { id, contextLost: lostActivityContext({ activityLog }) ? true : undefined },
      };
    }
  }
  return { activityLog, foldedActivity: undefined };
}

export async function fullActivity(db: DatabaseReader, message: StoredActivity) {
  if (!message.foldedActivity) return message.activityLog;
  return (await db.get(message.foldedActivity.id))?.log;
}

export async function transcriptActivity(db: DatabaseReader, message: StoredActivity, showsSteps: boolean) {
  if (!message.foldedActivity) return transcriptLogFields(message, showsSteps);
  if (!showsSteps) return { activityLog: message.activityLog, stepsFolded: true as const };
  return { activityLog: trimActivityLogForTranscript(await fullActivity(db, message)) };
}
