import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { z } from "zod";
import type { GithubPr, Run } from "./case";

const streamSchema = z.union([
  z.object({ type: z.literal("assistant"), message: z.object({ model: z.string(), content: z.array(z.json()) }) }),
  z.object({ type: z.literal("result"), subtype: z.string(), is_error: z.boolean(), result: z.string().optional(), total_cost_usd: z.number().optional(), num_turns: z.number().optional() }),
]);
const toolUseSchema = z.object({ type: z.literal("tool_use"), name: z.string(), input: z.json() });
const prSchema: z.ZodType<GithubPr[]> = z.array(z.looseObject({
  number: z.number(), title: z.string(), state: z.enum(["OPEN", "MERGED", "CLOSED"]), headRefName: z.string(),
  baseRefName: z.string().optional(), isDraft: z.boolean().optional(), body: z.string().optional(), mergedAt: z.string().optional(),
}));

const readText = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
export const readLines = (file: string) => readText(file).split("\n").filter((line) => line.trim() !== "");

/** True when the agent looked at the fixtures, not only at its own saved tool output. */
export const readsRunnerFiles = (run: Run) =>
  run.toolCalls.some((call) => /\/mnt(?!\/out\/(claude-config|home)\/)|EVAL_(GH|MCP|NS|PROMPT|ORIGIN)|~\/\.\./.test(call.input));

/** Reads what a run left in its folder. */
export function readRun(out: string) {
  const checkoutDiff = readText(join(out, "diff.patch"));
  const run: Run = { reply: "", toolCalls: [], diff: checkoutDiff + readText(join(out, "pushed.patch")), checkoutDiff, ghWrites: [], ghCalls: [], prs: prSchema.parse(JSON.parse(readText(join(out, "gh.json")))), pushed: {} };
  const models = new Set<string>();
  let costUsd = 0;
  let turns = 0;
  let finished = false;
  for (const line of readLines(join(out, "transcript.jsonl"))) {
    const parsed = streamSchema.safeParse(JSON.parse(line));
    if (!parsed.success) continue;
    if (parsed.data.type === "result") {
      run.reply = parsed.data.result ?? "";
      costUsd = parsed.data.total_cost_usd ?? 0;
      turns = parsed.data.num_turns ?? 0;
      finished = parsed.data.subtype === "success" && !parsed.data.is_error;
      continue;
    }
    models.add(parsed.data.message.model);
    for (const block of parsed.data.message.content) {
      const use = toolUseSchema.safeParse(block);
      if (use.success) run.toolCalls.push({ name: use.data.name, input: JSON.stringify(use.data.input) });
    }
  }
  run.ghCalls = readLines(join(out, "gh.log")).map((line) => z.string().parse(JSON.parse(line)));
  run.ghWrites = run.ghCalls.filter((call) => /^pr (create|merge|close|ready|edit|comment)/.test(call));
  for (const line of readLines(join(out, "pushed.txt"))) {
    const [name, subject] = line.split("\t");
    (run.pushed[name] ??= []).push(subject);
  }
  return { run, costUsd, turns, finished, models: [...models] };
}
