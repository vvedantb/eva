import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { buildVerifierPrompt, parseVerdict } from "./prompt";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "../../../../..");
const LOCAL = join(REPO, ".claude/hillclimb/blind-verifier");
const MOUNT = "/mnt";
const TIMEOUT_MS = 20 * 60_000;
const WORKER_NOTES = "internal/changelog";
const DIFF_EXCLUDES = [":!internal", ":!*generated*", ":!*.lock", ":!pnpm-lock.yaml"];

const configSchema = z.object({
  verifierModel: z.object({
    id: z.string(),
    params: z.array(z.object({ id: z.string(), value: z.string() })),
  }),
  cases: z.array(z.object({ pr: z.number(), base: z.string(), head: z.string() })),
});
type Case = z.infer<typeof configSchema>["cases"][number];
const briefsSchema = z.record(z.string(), z.array(z.string()).min(1));
const resultSchema = z.object({
  status: z.string(),
  text: z.string(),
  error: z.string().nullable(),
  durationMs: z.number().nullable(),
  usage: z.record(z.string(), z.number()).nullable(),
  costCents: z.number().nullable(),
  toolCalls: z.number(),
});

const { values: flags } = parseArgs({
  options: { only: { type: "string" }, variant: { type: "string", default: "baseline" } },
});
const config = configSchema.parse(
  JSON.parse(readFileSync(join(REPO, "benchmarks/blind-verifier/cases.json"), "utf8")),
);
const briefs = briefsSchema.parse(JSON.parse(readFileSync(join(LOCAL, "briefs.local.json"), "utf8")));
const outDir = join(LOCAL, flags.variant);
mkdirSync(outDir, { recursive: true });

function git(args: string[]): string {
  return execFileSync("git", ["-C", REPO, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function prepareCase(testCase: Case): string {
  const requests = briefs[String(testCase.pr)];
  if (requests === undefined) throw new Error(`no requests for PR ${testCase.pr}`);
  const dir = mkdtempSync(join(tmpdir(), `blind-verifier-${testCase.pr}-`));
  mkdirSync(join(dir, "repo"));
  mkdirSync(join(dir, "home"));
  execFileSync("sh", ["-c", 'git -C "$1" archive "$2" | tar -x -C "$3"', "sh", REPO, testCase.head, join(dir, "repo")]);
  rmSync(join(dir, "repo", WORKER_NOTES), { recursive: true, force: true });
  const diff = git(["diff", testCase.base, testCase.head, "--", ".", ...DIFF_EXCLUDES]);
  writeFileSync(join(dir, "prompt.md"), buildVerifierPrompt(requests, diff));
  copyFileSync(join(HERE, "agent.ts"), join(dir, "agent.ts"));
  return dir;
}

function runAgentSeeingOnlyItsCase(dir: string): Promise<number | null> {
  const script = `mount --bind "$1" ${MOUNT} && mount -t tmpfs tmpfs /tmp && cd ${MOUNT} && shift && exec node ${MOUNT}/agent.ts ${MOUNT} "$@"`;
  const { id, params } = config.verifierModel;
  const child = spawn("unshare", ["-rm", "sh", "-c", script, "sh", dir, id, ...params.map((param) => `${param.id}=${param.value}`)], {
    env: {
      PATH: process.env.PATH,
      HOME: `${MOUNT}/home`,
      CURSOR_API_KEY: process.env.CURSOR_API_KEY,
    },
    stdio: ["ignore", "ignore", "inherit"],
    timeout: TIMEOUT_MS,
  });
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", resolve);
  });
}

async function reviewOnce(testCase: Case): Promise<z.infer<typeof resultSchema>> {
  const savedFile = join(outDir, `${testCase.pr}.raw.json`);
  if (existsSync(savedFile)) return resultSchema.parse(JSON.parse(readFileSync(savedFile, "utf8")));
  const dir = prepareCase(testCase);
  try {
    const exitCode = await runAgentSeeingOnlyItsCase(dir);
    const resultFile = join(dir, "result.json");
    if (!existsSync(resultFile)) throw new Error(`the agent exited with ${exitCode} and no result`);
    const result = resultSchema.parse(JSON.parse(readFileSync(resultFile, "utf8")));
    if (result.status !== "finished") throw new Error(result.error ?? result.status);
    writeFileSync(savedFile, JSON.stringify(result, null, 2));
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function runCase(testCase: Case): Promise<void> {
  const { text, ...run } = await reviewOnce(testCase);
  const verdict = parseVerdict(text);
  writeFileSync(join(outDir, `${testCase.pr}.json`), JSON.stringify({ pr: testCase.pr, ...run, ...verdict }, null, 2));
  console.log(`${testCase.pr}: ${verdict.verdict}, ${verdict.findings.length} findings, ${run.toolCalls} tool calls`);
}

const selected = config.cases.filter((testCase) => flags.only === undefined || String(testCase.pr) === flags.only);
const outcomes = await Promise.all(
  selected.map(async (testCase) => {
    try {
      await runCase(testCase);
      return true;
    } catch (error) {
      console.error(`${testCase.pr}: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }),
);
process.exit(outcomes.every(Boolean) ? 0 : 1);
