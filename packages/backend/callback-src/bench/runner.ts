import {
  appendFileSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  symlinkSync,
} from "fs";
import { fileURLToPath } from "url";
import { z } from "zod";
import { resolveExperimentalFlags } from "../../convex/_auth/experimentalFlags";
import {
  buildEditPrompt,
  chatSystemPrompt,
} from "../../convex/_sessions/prompts";
import { SESSION_TOOLS } from "../../convex/_sessions/sessionPrompt";
import {
  buildStubMarkdown,
  listSystemSkills,
} from "../../convex/_systemSkills/registry";
import { buildCustomInstructionsBlock } from "../../convex/prompts";
import {
  PLAN_STEP_INSTRUCTION,
  VERIFY_BEFORE_FINISH_INSTRUCTION,
} from "../../convex/prompts/shared";
import { BENCH_FACTS } from "./placeholders";

const LAYERS = ["system", "wrapper", "mcp", "skills", "verify", "plan"] as const;
type Layer = (typeof LAYERS)[number];

const MCP_STUB_FILE = "eva-mcp-stub.mjs";
const SKILL_PARENT_DIRS = [".agents/skills", ".agents", ".claude/skills", ".claude"];

const benchEnv = z.object({
  EVA_BENCH_INSTRUCTION_FILE: z.string().min(1),
  EVA_BENCH_OUTPUT_FILE: z.string().min(1),
  EVA_BENCH_LAYERS: z.string(),
  AI_MODEL: z.string().min(1),
});

function parseLayers(raw: string): Set<Layer> {
  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const parsed = z.array(z.enum(LAYERS)).safeParse(names);
  if (!parsed.success) {
    throw new Error(
      `EVA_BENCH_LAYERS must be a comma list of ${LAYERS.join(", ")}; got "${raw}"`,
    );
  }
  return new Set(parsed.data);
}

function linkCheckout(workDir: string, taskDir: string): void {
  if (!existsSync(workDir)) {
    symlinkSync(taskDir, workDir);
    return;
  }
  if (!lstatSync(workDir).isSymbolicLink() || realpathSync(workDir) !== realpathSync(taskDir)) {
    throw new Error(`${workDir} already exists and is not a link to ${taskDir}`);
  }
}

function removeEmptySkillDirs(workDir: string): void {
  for (const dir of SKILL_PARENT_DIRS) {
    try {
      rmdirSync(`${workDir}/${dir}`);
    } catch {
    }
  }
}

function wrapInstruction(instruction: string, model: string): string {
  return buildEditPrompt({
    repo: {
      owner: BENCH_FACTS.repoOwner,
      name: BENCH_FACTS.repoName,
      baseBranch: BENCH_FACTS.baseBranch,
    },
    branchName: BENCH_FACTS.branchName,
    message: instruction,
    rootDirectory: "",
    customInstructionsBlock: buildCustomInstructionsBlock(undefined, undefined),
    devPort: BENCH_FACTS.devPort,
    staticInSystemPrompt: chatSystemPrompt(model) !== undefined,
    runtime: {
      ownerKey: BENCH_FACTS.ownerKey,
      runsServices: true,
      askTeammatesEnabled: resolveExperimentalFlags(null).askTeammates,
    },
  });
}

async function main(): Promise<boolean> {
  const parsedEnv = benchEnv.safeParse(process.env);
  if (!parsedEnv.success) {
    throw new Error(
      "missing benchmark env: " +
        parsedEnv.error.issues.map((issue) => issue.path.join(".")).join(", "),
    );
  }
  const env = parsedEnv.data;
  const layers = parseLayers(env.EVA_BENCH_LAYERS);
  const instruction = readFileSync(env.EVA_BENCH_INSTRUCTION_FILE, "utf8");
  const taskDir = process.cwd();

  process.env.AI_PROVIDER = "claude";
  process.env.ALLOWED_TOOLS = SESSION_TOOLS;
  const systemPrompt = layers.has("system")
    ? (chatSystemPrompt(env.AI_MODEL) ?? "")
    : "";
  const candidates = [
    layers.has("plan") ? PLAN_STEP_INSTRUCTION : "",
    layers.has("verify") ? VERIFY_BEFORE_FINISH_INSTRUCTION : "",
  ].join("");
  process.env.SYSTEM_PROMPT = (systemPrompt + candidates).trim();

  const { WORK_DIR } = await import("../config.js");
  linkCheckout(WORK_DIR, taskDir);
  const { reconcileSystemSkills } = await import("../runtime/systemSkills.js");
  const { buildSdkOptions, loadSdk } = await import("../providers/claudeSdk.js");

  if (layers.has("skills")) {
    reconcileSystemSkills(
      listSystemSkills()
        .filter((skill) => skill.alwaysInstalled === true)
        .map((skill) => ({
          name: skill.name,
          stub: buildStubMarkdown(skill),
        })),
    );
  }

  const options = {
    ...buildSdkOptions({ mode: "none", sessionId: null }),
    cwd: taskDir,
    ...(layers.has("mcp")
      ? {
          mcpServers: {
            eva: {
              type: "stdio" as const,
              command: process.execPath,
              args: [fileURLToPath(new URL(`./${MCP_STUB_FILE}`, import.meta.url))],
              env: {},
            },
          },
        }
      : {}),
  };
  const prompt = layers.has("wrapper")
    ? wrapInstruction(instruction, env.AI_MODEL)
    : instruction;

  let succeeded = false;
  try {
    const sdk = await loadSdk();
    for await (const message of sdk.query({ prompt, options })) {
      appendFileSync(env.EVA_BENCH_OUTPUT_FILE, JSON.stringify(message) + "\n");
      if (message.type === "result") {
        succeeded = message.subtype === "success" && !message.is_error;
      }
    }
  } finally {
    if (layers.has("skills")) {
      reconcileSystemSkills([]);
      removeEmptySkillDirs(WORK_DIR);
    }
  }
  return succeeded;
}

try {
  const succeeded = await main();
  if (!succeeded) console.error("eva-bench: the turn did not end with a successful result");
  process.exit(succeeded ? 0 : 1);
} catch (error) {
  console.error("eva-bench: " + (error instanceof Error ? error.message : String(error)));
  process.exit(2);
}
