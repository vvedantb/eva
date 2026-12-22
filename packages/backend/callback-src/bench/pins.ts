import { CLAUDE_CODE_VERSION } from "../../convex/_sandbox_runtime/claudeCliVersion";
import { DEFAULT_AI_MODEL } from "../../convex/_validators/aiModels";
import { SDK_VERSION } from "../providers/claudeSdk.js";

/** Read by `scripts/build-bench-runner.mjs`. @public */
export const BENCH_PINS = {
  claudeCodeVersion: CLAUDE_CODE_VERSION,
  agentSdkVersion: SDK_VERSION,
  defaultModel: DEFAULT_AI_MODEL,
};
