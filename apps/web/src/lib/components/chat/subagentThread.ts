import type { ActivityStep } from "@vvedantb/ui";

type SubagentThreadBlock =
  | { kind: "text"; text: string }
  | { kind: "steps"; steps: ActivityStep[] };

export interface SubagentThread {
  prompt?: string;
  blocks: SubagentThreadBlock[];
  result?: string;
}

export function buildSubagentThread(
  steps: ReadonlyArray<ActivityStep>,
  toolUseId: string,
  includeResult: boolean,
): SubagentThread {
  let prompt: string | undefined;
  let result: string | undefined;
  const blocks: SubagentThreadBlock[] = [];

  for (const step of steps) {
    if (step.type === "subtask" && step.toolUseId === toolUseId) {
      const spawnPrompt = step.contentPreview?.trim();
      if (spawnPrompt && prompt === undefined) prompt = spawnPrompt;
      const output = step.output?.text.trim();
      if (output) result = output;
      continue;
    }
    if (step.parentToolUseId !== toolUseId) continue;
    if (step.type === "response") {
      const text = step.output?.text.trim();
      if (text) blocks.push({ kind: "text", text });
      continue;
    }
    const last = blocks.at(-1);
    if (last?.kind === "steps") last.steps.push(step);
    else blocks.push({ kind: "steps", steps: [step] });
  }

  const last = blocks.at(-1);
  const repeatsLastText = last?.kind === "text" && last.text === result;
  return {
    prompt,
    blocks,
    result: includeResult && !repeatsLastText ? result : undefined,
  };
}

export function isEmptySubagentThread(thread: SubagentThread): boolean {
  return (
    thread.prompt === undefined &&
    thread.blocks.length === 0 &&
    thread.result === undefined
  );
}
