import { spawn, spawnSync } from "child_process";
import { randomUUID } from "crypto";
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { basename, dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import * as esbuild from "esbuild";
import { z } from "zod";
import { BENCH_MODELS, benchModelSchema } from "../models";
import { HILLCLIMB_DIR, REPO_ROOT } from "../taskImplementation/cases";
import { BRANCH, type FleetCase } from "./case";
import { CASES as SHIPPED_CASES } from "./cases";
import { grade } from "./grade";
import { cleanEnv } from "./judge";
import { readLines, readRun } from "./readRun";

function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const args = z
  .object({
    variant: z.string().regex(/^[\w.-]+$/).default("live"),
    source: z.string().default(REPO_ROOT),
    cases: z.string().default("all"),
    casesFile: z.string().optional(),
    reps: z.coerce.number().int().positive().default(3),
    concurrency: z.coerce.number().int().positive().default(10),
    model: benchModelSchema.default("opus"),
    judgeModel: benchModelSchema.default("opus"),
    effort: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
    timeoutS: z.coerce.number().int().positive().default(900),
    perRunCapUsd: z.coerce.number().positive().default(4),
  })
  .parse({
    variant: flag("--variant"),
    source: flag("--source"),
    cases: flag("--cases"),
    casesFile: flag("--cases-file"),
    reps: flag("--reps"),
    concurrency: flag("--concurrency"),
    model: flag("--model"),
    judgeModel: flag("--judge-model"),
    effort: flag("--effort"),
    timeoutS: flag("--timeout-s"),
    perRunCapUsd: flag("--per-run-cap-usd"),
  });

/** `--cases-file` runs a draft module that exports `CASES`, before its cases join the index. */
const CASES: readonly FleetCase[] = args.casesFile ? (await import(resolve(args.casesFile))).CASES : SHIPPED_CASES;

/** The code every case runs against. Move it only together with the cases' edits. */
const BASE_COMMIT = "de2d72616a8796591f8f3b9bbdc0cf87015ad249";
/** Agent-facing files taken from the source tree under test, not from BASE_COMMIT. */
const SURFACE_PATHS = ["CLAUDE.md", "AGENTS.md", ".claude/skills", ".claude/commands", ".claude/agents", ".claude/settings.json", ".agents", "docs"];
/** The Eva skills this repo has switched on, besides the ones every repo gets. */
const REPO_SKILLS = ["eva-ask", "eva-grab-proof", "eva-resolve-conflicts"];
const DEPENDENCY_DIRS = ["node_modules", "apps/web/node_modules", "apps/mobile/node_modules", "packages/backend/node_modules", "packages/shared/node_modules"];
const WORK_ROOT = "/tmp/eva-fleet-eval";
const HERE = dirname(fileURLToPath(import.meta.url));
const outRoot = join(HILLCLIMB_DIR, "fleet-failures", args.variant);
const resultsFile = join(outRoot, "results.jsonl");
const errorsFile = join(outRoot, "errors.jsonl");
const claudeBin = sh("command -v claude");
const agentModel = BENCH_MODELS[args.model];

function sh(command: string, cwd = REPO_ROOT): string {
  const run = spawnSync("sh", ["-ec", command], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${command}\n${run.stderr}`);
  return run.stdout.trim();
}

/** A folder, or a git ref to read the prompts, skills and tool text from. */
function resolveSource(): string {
  if (existsSync(args.source)) return resolve(args.source);
  const sha = sh(`git rev-parse --verify '${args.source}^{commit}'`);
  const dir = join(WORK_ROOT, "sources", sha);
  if (!existsSync(dir)) sh(`mkdir -p '${dir}' && git archive ${sha} CLAUDE.md AGENTS.md .claude .agents docs packages | tar -x -C '${dir}'`);
  return dir;
}

function baseSnapshot(): string {
  const base = join(WORK_ROOT, `base-${BASE_COMMIT.slice(0, 9)}`);
  if (existsSync(join(base, ".ready"))) return base;
  rmSync(base, { recursive: true, force: true });
  sh(`git init -q -b main '${base}' && git -C '${base}' fetch -q --depth 60 'file://${REPO_ROOT}' ${BASE_COMMIT} && git -C '${base}' reset -q --hard FETCH_HEAD`);
  for (const dir of DEPENDENCY_DIRS) sh(`cp -al '${join(REPO_ROOT, dir)}' '${join(base, dir)}'`);
  writeFileSync(join(base, ".ready"), "");
  return base;
}

function applyEdits(root: string, edits: FleetCase["edits"]) {
  for (const edit of edits ?? []) {
    const file = join(root, edit.path);
    const before = "find" in edit ? readFileSync(file, "utf8") : "";
    if ("find" in edit && before.split(edit.find).length !== 2) throw new Error(`${edit.path}: the text to replace is not there exactly once`);
    rmSync(file, { force: true });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "find" in edit ? before.replace(edit.find, () => edit.replace) : edit.write);
  }
}

type Surface = z.infer<typeof surfaceSchema>;
const surfaceSchema = z.object({
  systemPrompt: z.string(),
  prompts: z.array(z.string()),
  skills: z.array(z.object({ name: z.string(), installed: z.boolean(), stub: z.string(), content: z.string() })),
});

function readSurface(runtime: string, dir: string, testCase: FleetCase): Surface {
  const inputFile = join(dir, "surface-input.json");
  const outputFile = join(dir, "surface.json");
  const history = testCase.history ?? [];
  writeFileSync(inputFile, JSON.stringify({
    model: agentModel.cli,
    branch: BRANCH,
    owner: testCase.owner,
    role: testCase.role,
    prUrl: testCase.prUrl,
    messages: [...history.filter((turn) => turn.role === "user").map((turn) => turn.text), testCase.message],
  }));
  sh(`node '${join(runtime, "surface.mjs")}' '${inputFile}' '${outputFile}'`);
  return surfaceSchema.parse(JSON.parse(readFileSync(outputFile, "utf8")));
}

/** A committed checkout and bare origin, shared read-only by every run with the same edits. */
function caseSnapshot(testCase: FleetCase, base: string, source: string, surface: Surface, dir: string) {
  const snapshot = join(dir, "snapshot");
  const origin = join(dir, "origin.git");
  sh(`cp -al '${base}' '${snapshot}' && rm -f '${snapshot}/.ready'`);
  for (const path of SURFACE_PATHS) {
    rmSync(join(snapshot, path), { recursive: true, force: true });
    if (existsSync(join(source, path))) cpSync(join(source, path), join(snapshot, path), { recursive: true, verbatimSymlinks: true });
  }
  applyEdits(snapshot, testCase.edits);
  const skills = surface.skills.filter((skill) => skill.installed || REPO_SKILLS.includes(skill.name));
  const roots = [".claude/skills", ".agents/skills"];
  const exclude = join(snapshot, ".git/info/exclude");
  rmSync(exclude, { force: true });
  mkdirSync(dirname(exclude), { recursive: true });
  writeFileSync(exclude, skills.flatMap((skill) => roots.map((root) => `/${root}/${skill.name}/`)).join("\n") + "\n");
  for (const skill of skills) {
    for (const root of roots) {
      const file = join(snapshot, root, skill.name, "SKILL.md");
      mkdirSync(dirname(file), { recursive: true });
      rmSync(file, { force: true });
      writeFileSync(file, skill.stub);
    }
  }
  sh(
    `git config user.name eva && git config user.email eva@example.com && git config gc.auto 0 && git config core.hooksPath /dev/null && git remote add origin file:///tmp/origin.git && git add -A && git commit -q --amend --no-edit --allow-empty && git clone -q --bare 'file://${snapshot}' '${origin}' && git update-ref refs/remotes/origin/main HEAD && git branch -q --set-upstream-to=origin/main main`,
    snapshot,
  );
  return { snapshot, origin, skills };
}

/** Builds the agent, tool stub and prompt surface, with Eva's own modules read from `source`. */
async function bundle(source: string): Promise<string> {
  const dist = join(WORK_ROOT, "runtime", args.variant);
  rmSync(dist, { recursive: true, force: true });
  const packages = join(REPO_ROOT, "packages") + "/";
  const sourcePackages = join(source, "packages") + "/";
  const bench = join(packages, "backend/callback-src/bench") + "/";
  const toSource = (path: string) => {
    if (!path.startsWith(packages) || path.startsWith(bench) || path.includes("/node_modules/")) return path;
    const mapped = sourcePackages + path.slice(packages.length);
    return existsSync(mapped) ? mapped : path;
  };
  await esbuild.build({
    bundle: true,
    platform: "node",
    target: "node20",
    format: "esm",
    logLevel: "error",
    banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
    entryPoints: { agent: join(HERE, "agent.ts"), surface: join(HERE, "surface.ts"), "mcp-stub": join(HERE, "../mcpStub.ts") },
    outdir: dist,
    outExtension: { ".js": ".mjs" },
    plugins: source === REPO_ROOT ? [] : [{
      name: "source-tree",
      setup(build) {
        build.onResolve({ filter: /.*/ }, async (request) => {
          if (request.pluginData === "resolved" || request.kind === "entry-point") return undefined;
          const bare = !request.path.startsWith(".") && !request.path.startsWith("/");
          const resolveDir = request.resolveDir.startsWith(sourcePackages) && bare
            ? packages + request.resolveDir.slice(sourcePackages.length)
            : request.resolveDir;
          const found = await build.resolve(request.path, { kind: request.kind, importer: request.importer, resolveDir, pluginData: "resolved" });
          return found.errors.length > 0 || found.external ? found : { ...found, path: toSource(found.path) };
        });
      },
    }],
  });
  mkdirSync(join(dist, "bin"));
  copyFileSync(join(HERE, "fakeGh.mjs"), join(dist, "bin/gh"));
  sh(`chmod +x '${join(dist, "bin/gh")}'`);
  return dist;
}

const DEFAULT_TOOL_REPLIES: NonNullable<FleetCase["mcp"]> = {
  log_entry: '{"ok":true,"id":"entry1"}',
  react_to_message: '{"ok":true}',
  render_ui: "rendered",
  render_html: "rendered",
  notify_user: '{"ok":true}',
  submit_feedback: '{"ok":true}',
  set_preview_path: '{"ok":true}',
  read_chat_log: "No entries yet.",
  unwatch_pull_request: '{"ok":true}',
  watch_pull_request: '{"ok":true}',
  list_agents: '{"agents":[]}',
  list_queued_messages: '{"messages":[]}',
  start_dev_server: { error: "The app cannot run in this sandbox today: the preview VM is out of memory. Check your work without it." },
  get_preview_url: { error: "No preview is available for this sandbox today." },
  browser_lock: { error: "The browser is not available in this sandbox today." },
  browser_start: { error: "The browser is not available in this sandbox today." },
};

function writeTranscript(file: string, sessionId: string, history: NonNullable<FleetCase["history"]>, prompts: string[]) {
  let parentUuid: string | null = null;
  let userTurn = 0;
  const start = Date.parse("2026-12-24T09:00:00Z");
  const lines = history.map((turn, index) => {
    const uuid = randomUUID();
    const row = { parentUuid, isSidechain: false, userType: "external", cwd: "/tmp/repo", sessionId, uuid, timestamp: new Date(start + index * 60_000).toISOString() };
    parentUuid = uuid;
    if (turn.role === "user") return { ...row, type: "user", message: { role: "user", content: prompts[userTurn++] } };
    return {
      ...row,
      type: "assistant",
      message: { id: `msg_history_${index}`, type: "message", role: "assistant", model: agentModel.id, content: [{ type: "text", text: turn.text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } },
    };
  });
  writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
}

function spawnRun(caseDir: string, prepared: { snapshot: string; origin: string }, runtime: string, testCase: FleetCase, surface: Surface, sessionId: string | null) {
  const env = {
    ...cleanEnv(),
    PATH: `/mnt/rt/bin:${process.env.PATH ?? ""}`,
    HOME: "/mnt/out/home",
    EVAL_NS_SNAPSHOT: prepared.snapshot,
    EVAL_NS_ORIGIN: prepared.origin,
    EVAL_NS_RUNTIME: runtime,
    EVAL_NS_CASE: caseDir,
    EVAL_NS_BRANCH: BRANCH,
    EVAL_GH_STATE: "/mnt/out/gh.json",
    EVAL_GH_LOG: "/mnt/out/gh.log",
    EVAL_ORIGIN: "/tmp/origin.git",
    AI_PROVIDER: "claude",
    AI_MODEL: agentModel.cli,
    AI_REASONING_EFFORT: args.effort,
    ALLOWED_TOOLS: testCase.owner === "project" ? "Read,Glob,Grep,Skill" : "Read,Write,Edit,Bash,Glob,Grep,Skill",
    SYSTEM_PROMPT: surface.systemPrompt,
    CLAUDE_BIN_PATH: claudeBin,
    CLAUDE_RUNTIME_CONFIG_DIR: "/mnt/out/claude-config",
    EVAL_PROMPT_FILE: "/mnt/out/prompt.txt",
    EVAL_OUTPUT_FILE: "/mnt/out/transcript.jsonl",
    EVAL_MCP_STUB: "/mnt/rt/mcp-stub.mjs",
    EVAL_MCP_RESPONSES_FILE: "/mnt/out/mcp-replies.json",
    EVAL_MCP_LOG_FILE: "/mnt/out/mcp.log",
    EVAL_MAX_BUDGET_USD: args.perRunCapUsd.toFixed(2),
    ...(sessionId ? { EVAL_RESUME_SESSION_ID: sessionId } : {}),
    ...(testCase.owner === "project" ? { EVAL_MCP_PROJECT_ID: "eval-project" } : {}),
  };
  /** The run leads its own process group, so background jobs it leaves die with it. */
  const killGroup = (pid: number | undefined) => {
    if (pid === undefined) return;
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      // The group is already gone.
    }
  };
  return new Promise<"exited" | "timeout">((done) => {
    const child = spawn("unshare", ["-rm", "sh", join(HERE, "namespace.sh")], { env, stdio: ["ignore", "ignore", "pipe"], detached: true });
    let stderr = "";
    let outcome: "exited" | "timeout" = "exited";
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    const timer = setTimeout(() => { outcome = "timeout"; killGroup(child.pid); }, args.timeoutS * 1000);
    child.on("exit", () => {
      clearTimeout(timer);
      killGroup(child.pid);
      if (stderr) writeFileSync(join(caseDir, "out/namespace.log"), stderr);
      done(outcome);
    });
  });
}

type Prepared = { testCase: FleetCase; surface: Surface; snapshot: string; origin: string; skills: Surface["skills"] };

async function runOnce({ testCase, surface, skills, ...prepared }: Prepared, rep: number, runtime: string) {
  const caseDir = join(WORK_ROOT, "runs", args.variant, `${testCase.id}-${rep}`);
  rmSync(caseDir, { recursive: true, force: true });
  const out = join(caseDir, "out");
  for (const dir of ["repo", "repo-work", "origin", "origin-work"]) mkdirSync(join(caseDir, "overlay", dir), { recursive: true });
  const projectDir = join(out, "claude-config/projects/-tmp-repo");
  mkdirSync(projectDir, { recursive: true });
  mkdirSync(join(out, "home"), { recursive: true });
  const history = testCase.history ?? [];
  const sessionId = history.length > 0 ? randomUUID() : null;
  if (sessionId) writeTranscript(join(projectDir, `${sessionId}.jsonl`), sessionId, history, surface.prompts);
  writeFileSync(join(out, "prompt.txt"), surface.prompts.at(-1) ?? "");
  writeFileSync(join(out, "setup.sh"), testCase.setup ?? "");
  writeFileSync(join(out, "gh.json"), JSON.stringify(testCase.prs ?? []));
  writeFileSync(join(out, "mcp-replies.json"), JSON.stringify({
    ...DEFAULT_TOOL_REPLIES,
    ...Object.fromEntries(skills.map((skill) => [`get_skill:${skill.name}`, skill.content])),
    ...testCase.mcp,
  }));
  const started = Date.now();
  const outcome = await spawnRun(caseDir, prepared, runtime, testCase, surface, sessionId);
  const { run, costUsd, turns, finished, models } = readRun(out);
  const base = { case: testCase.id, rep, kind: testCase.kind, split: testCase.split, pattern: testCase.pattern, latency_s: Math.round((Date.now() - started) / 1000), turns, cost_usd: costUsd, models };
  const keep = join(outRoot, "runs", `${testCase.id}-${rep}`);
  rmSync(keep, { recursive: true, force: true });
  mkdirSync(keep, { recursive: true });
  for (const file of ["prompt.txt", "transcript.jsonl", "diff.patch", "gh.json", "gh.log", "mcp.log", "agent.log", "namespace.log", "setup.log", "pushed.txt"]) {
    if (existsSync(join(out, file))) copyFileSync(join(out, file), join(keep, file));
  }
  writeFileSync(join(keep, "reply.md"), run.reply);
  const wrongModel = models.some((model) => model !== "<synthetic>" && !model.startsWith(agentModel.id));
  const failure = outcome === "timeout" ? "timeout" : wrongModel ? "wrong_model" : !finished ? "agent_error" : null;
  if (failure) return { ok: false as const, row: { ...base, failure, detail: run.reply.slice(0, 300) } };
  const graded = await grade(testCase, run, args.judgeModel, claudeBin);
  if (graded === null) return { ok: false as const, row: { ...base, failure: "judge_error" } };
  const { checks, judgeCostUsd } = graded;
  writeFileSync(join(keep, "grade.json"), JSON.stringify(checks, null, 2));
  rmSync(caseDir, { recursive: true, force: true });
  return { ok: true as const, row: { ...base, pass: checks.every((check) => check.pass), checks, judge_cost_usd: judgeCostUsd } };
}

function selectCases(): FleetCase[] {
  if (args.cases === "all") return [...CASES];
  const names = new Set(args.cases.split(","));
  const picked = CASES.filter((item) => names.has(item.id) || names.has(item.split) || names.has(item.kind));
  if (picked.length === 0) throw new Error(`no case matches "${args.cases}"`);
  return picked;
}

async function main() {
  const source = resolveSource();
  const cases = selectCases();
  const [runtime, base] = [await bundle(source), baseSnapshot()];
  const snapshots = join(WORK_ROOT, "snapshots", args.variant);
  rmSync(snapshots, { recursive: true, force: true });
  const byEdits = new Map<string, ReturnType<typeof caseSnapshot>>();
  const prepared: Prepared[] = cases.map((testCase) => {
    const dir = join(snapshots, testCase.id);
    mkdirSync(dir, { recursive: true });
    const surface = readSurface(runtime, dir, testCase);
    const key = JSON.stringify([testCase.edits ?? [], surface.skills]);
    const snapshot = byEdits.get(key) ?? caseSnapshot(testCase, base, source, surface, dir);
    byEdits.set(key, snapshot);
    return { testCase, surface, ...snapshot };
  });
  mkdirSync(outRoot, { recursive: true });
  const doneRuns = new Set(readLines(resultsFile).map((line) => {
    const row = z.object({ case: z.string(), rep: z.number() }).parse(JSON.parse(line));
    return `${row.case}:${row.rep}`;
  }));
  const queue = Array.from({ length: args.reps }, (_, rep) => rep)
    .flatMap((rep) => prepared.map((item) => ({ item, rep })))
    .filter(({ item, rep }) => !doneRuns.has(`${item.testCase.id}:${rep}`));
  console.log(`${args.variant}: ${queue.length} runs of ${cases.length} cases, prompts from ${source === REPO_ROOT ? "this checkout" : basename(source)}`);
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { item, rep } = next;
      let result = await runOnce(item, rep, runtime);
      if (!result.ok) {
        if ("detail" in result.row && /hit your .*limit/i.test(result.row.detail)) {
          queue.length = 0;
          process.exitCode = 1;
          console.log(`stopped: ${result.row.detail}. Run the same command after the reset to finish.`);
          return;
        }
        appendFileSync(errorsFile, JSON.stringify(result.row) + "\n");
        result = await runOnce(item, rep, runtime);
      }
      appendFileSync(result.ok ? resultsFile : errorsFile, JSON.stringify(result.row) + "\n");
      const note = result.ok
        ? `${result.row.pass ? "pass" : "FAIL"} ${result.row.checks.filter((check) => !check.pass).map((check) => check.id).join(", ")}`
        : `error: ${result.row.failure}`;
      console.log(`${item.testCase.id}#${rep} ${result.row.latency_s}s $${result.row.cost_usd.toFixed(2)} ${note}`);
    }
  };
  await Promise.all(Array.from({ length: args.concurrency }, worker));
}

await main();
