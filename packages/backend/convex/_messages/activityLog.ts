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
 * for …" and its question cards until a reader opens it, so its other steps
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
    return { activityLog: JSON.stringify(questionsAndAgentRows(steps)), stepsFolded: true };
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

function questionsAndAgentRows(steps: StoredStep[]): object[] {
  const agentsWithRow = new Set(
    steps.flatMap((step) => (step.type === "subtask" && step.toolUseId ? [step.toolUseId] : [])),
  );
  return steps.flatMap((step): object[] => {
    if (step.type === "question" || isCompactionStep(step)) return [step];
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
