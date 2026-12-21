import { appendFileSync, readFileSync } from "fs";
import { z } from "zod";

const env = z
  .object({
    EVAL_PROMPT_FILE: z.string().min(1),
    EVAL_OUTPUT_FILE: z.string().min(1),
    EVAL_MCP_STUB: z.string().min(1),
    EVAL_MAX_BUDGET_USD: z.coerce.number().positive(),
    EVAL_RESUME_SESSION_ID: z.string().min(1).optional(),
    EVAL_MCP_PROJECT_ID: z.string().min(1).optional(),
  })
  .parse(process.env);

const { WORK_DIR } = await import("../../config.js");
const { buildSdkOptions, loadSdk } = await import("../../providers/claudeSdk.js");

const options = {
  ...buildSdkOptions(
    env.EVAL_RESUME_SESSION_ID
      ? { mode: "resume", sessionId: env.EVAL_RESUME_SESSION_ID }
      : { mode: "none", sessionId: null },
  ),
  cwd: WORK_DIR,
  maxBudgetUsd: env.EVAL_MAX_BUDGET_USD,
  mcpServers: {
    eva: {
      type: "stdio" as const,
      command: process.execPath,
      args: [env.EVAL_MCP_STUB],
      env: Object.fromEntries(
        env.EVAL_MCP_PROJECT_ID ? [["EVAL_MCP_PROJECT_ID", env.EVAL_MCP_PROJECT_ID]] : [],
      ),
    },
  },
};

const sdk = await loadSdk();
let exitCode = 1;
for await (const message of sdk.query({
  prompt: readFileSync(env.EVAL_PROMPT_FILE, "utf8"),
  options,
})) {
  appendFileSync(env.EVAL_OUTPUT_FILE, JSON.stringify(message) + "\n");
  if (message.type === "result") exitCode = message.is_error ? 1 : 0;
}
process.exit(exitCode);
