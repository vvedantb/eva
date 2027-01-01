"use node";

export const CALLBACK_SCRIPT = `var __defProp = Object.defineProperty;
var __export = (target2, all) => {
  for (var name in all)
    __defProp(target2, name, { get: all[name], enumerable: true });
};

// packages/backend/callback-src/index.ts
import { mkdirSync as mkdirSync10, unlinkSync as unlinkSync3 } from "fs";

// packages/backend/callback-src/config.ts
import { existsSync } from "fs";

// packages/shared/src/agentTurnLimits.ts
var TURN_MAX_RUNTIME_MS = 8 * 60 * 60 * 1e3;
var TURN_BACKSTOP_MS = TURN_MAX_RUNTIME_MS + 30 * 60 * 1e3;
var TURN_MAX_RUNTIME_HOURS = TURN_MAX_RUNTIME_MS / 36e5;
var TURN_BACKSTOP_ERROR = \`Turn exceeded the \${TURN_BACKSTOP_MS / 36e5}-hour limit\`;
var TURN_MAX_RUNTIME_ERROR = "The assistant exceeded the maximum turn runtime.";
var ATTEMPT_MAX_RUNTIME_ERROR_FRAGMENT = "terminated after max runtime of";
var TURN_CONTINUE_DISPLAY = \`Continue: the last turn hit the \${TURN_MAX_RUNTIME_HOURS}-hour limit.\`;
var TURN_CONTINUE_PROMPT = \`Your last turn reached the \${TURN_MAX_RUNTIME_HOURS}-hour runtime limit and was stopped. Eva committed your work at that point. Check git status and git log, then continue the task from where you stopped. Do not repeat finished steps. If a step is very long (a benchmark or load test), run it in the background and check on it, so one turn does not hit the limit again.\`;
var USAGE_LIMIT_PATTERN = /out of extra usage|rate limit|usage limit|session limit|spend limit|token limit exceeded|hit your [\\w\\s-]*limit/;
function isUsageLimitError(text) {
  return USAGE_LIMIT_PATTERN.test(text.toLowerCase());
}

// packages/backend/callback-src/jsonGuards.ts
function isJsonObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function trimmedString(value) {
  return typeof value === "string" ? value.trim() || void 0 : void 0;
}

// packages/backend/callback-src/linkedRepos.ts
function isLinkedRepo(value) {
  if (!isJsonObject(value)) {
    return false;
  }
  return typeof value.owner === "string" && typeof value.name === "string" && typeof value.path === "string" && typeof value.branchName === "string" && typeof value.baseBranch === "string";
}
function parseLinkedReposEnv(raw) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error(
      "EVA_LINKED_REPOS: invalid JSON \\u2014 ignoring, running single-repo"
    );
    return [];
  }
  if (!Array.isArray(parsed)) {
    console.error(
      "EVA_LINKED_REPOS: unexpected shape \\u2014 ignoring, running single-repo"
    );
    return [];
  }
  const repos = [];
  for (const entry of parsed) {
    if (!isLinkedRepo(entry)) {
      console.error(
        "EVA_LINKED_REPOS: unexpected shape \\u2014 ignoring, running single-repo"
      );
      return [];
    }
    repos.push(entry);
  }
  return repos;
}
function resolveAgentCwd(workDir, workspaceRoot, useRoot) {
  return useRoot && workspaceRoot ? workspaceRoot : workDir;
}

// packages/shared/src/modelPricing.ts
var ANTHROPIC_PRICING_URL = "https://platform.claude.com/docs/en/about-claude/pricing";
var ANTHROPIC_PRICING_AS_OF = "2026-12-21";
function anthropicRow(inputPerMillion, cacheReadPerMillion, cacheWritePerMillion, outputPerMillion) {
  return {
    inputPerMillion,
    cacheReadPerMillion,
    cacheWritePerMillion,
    outputPerMillion,
    source: ANTHROPIC_PRICING_URL,
    asOf: ANTHROPIC_PRICING_AS_OF
  };
}
var CLAUDE_PRICING_PER_MILLION = {
  "claude-fable-5-2": anthropicRow(8, 0.2, 10, 40),
  "claude-mythos-5-2": anthropicRow(8, 0.2, 10, 40),
  "claude-fable-5-1": anthropicRow(10, 0.25, 12.5, 50),
  "claude-mythos-5-1": anthropicRow(10, 0.25, 12.5, 50),
  "claude-fable-5": anthropicRow(10, 1, 12.5, 50),
  "claude-mythos-5": anthropicRow(10, 1, 12.5, 50),
  "claude-opus-5-6": anthropicRow(4, 0.2, 5, 20),
  "claude-opus-5-5": anthropicRow(4, 0.2, 5, 20),
  "claude-opus-5": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-8": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-7": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-6": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-5": anthropicRow(5, 0.5, 6.25, 25),
  "claude-sonnet-5-6": anthropicRow(2, 0.1, 2.5, 10),
  "claude-sonnet-5-5": anthropicRow(2, 0.1, 2.5, 10),
  "claude-sonnet-5": anthropicRow(2, 0.2, 2.5, 10),
  "claude-sonnet-4-6": anthropicRow(3, 0.3, 3.75, 15),
  "claude-sonnet-4-5": anthropicRow(3, 0.3, 3.75, 15),
  "claude-haiku-5-5": anthropicRow(0.1, 0.01, 0.125, 0.5),
  "claude-haiku-4-5": anthropicRow(1, 0.1, 1.25, 5)
};
var CODEX_PRICING_PER_MILLION = {
  // 2026-09-11; verify against https://developers.openai.com/api/docs/pricing.
  "gpt-6-astra": { input: 10, cached: 1, output: 50 },
  "gpt-5.6-sol": { input: 5, cached: 0.5, output: 30 },
  "gpt-5.6-terra": { input: 2, cached: 0.2, output: 12 },
  "gpt-5.6-luna": { input: 0.2, cached: 0.02, output: 1.2 },
  "gpt-5.5": { input: 5, cached: 0.5, output: 30 },
  "gpt-5.5-pro": { input: 30, cached: 30, output: 180 },
  "gpt-5.4": { input: 1.25, cached: 0.125, output: 10 },
  "gpt-5.4-mini": { input: 0.25, cached: 0.025, output: 2 },
  "gpt-5.3-codex": { input: 1.25, cached: 0.125, output: 10 },
  "gpt-5.2-codex": { input: 1.25, cached: 0.125, output: 10 },
  "gpt-5-codex": { input: 1.25, cached: 0.125, output: 10 }
};

// packages/backend/callback-src/config.ts
var CONVEX_URL = process.env.CONVEX_URL;
var CONVEX_SITE_URL = process.env.CONVEX_SITE_URL || CONVEX_URL;
var CONVEX_TOKEN = process.env.CONVEX_TOKEN;
var STREAMING_HMAC = process.env.STREAMING_HMAC || "";
var HARNESS_CATALOG_TOKEN = process.env.HARNESS_CATALOG_TOKEN || "";
var HARNESS_CATALOG_SANDBOX_ID = process.env.HARNESS_CATALOG_SANDBOX_ID || "";
var ENTITY_ID = process.env.ENTITY_ID;
var STREAMING_ENTITY_ID = process.env.STREAMING_ENTITY_ID || ENTITY_ID;
var RUN_ID = process.env.RUN_ID || null;
var TURN_ID = process.env.TURN_ID || null;
var parsedTurnLeaseGeneration = Number(process.env.TURN_LEASE_GENERATION);
var TURN_LEASE_GENERATION = Number.isSafeInteger(parsedTurnLeaseGeneration) && parsedTurnLeaseGeneration > 0 ? parsedTurnLeaseGeneration : null;
var ENTITY_ID_FIELD = process.env.ENTITY_ID_FIELD;
var ROOT_DIRECTORY = process.env.ROOT_DIRECTORY || "";
var COMPLETION_MUTATION = process.env.COMPLETION_MUTATION;
var CLAIM_MUTATION = process.env.CLAIM_MUTATION;
var OPEN_SYNTHETIC_TURN_MUTATION = process.env.OPEN_SYNTHETIC_TURN_MUTATION;
var COMPLETE_SYNTHETIC_TURN_MUTATION = process.env.COMPLETE_SYNTHETIC_TURN_MUTATION;
var UPDATE_BACKGROUND_AGENTS_MUTATION = process.env.UPDATE_BACKGROUND_AGENTS_MUTATION;
var UPDATE_GOAL_MUTATION = process.env.UPDATE_GOAL_MUTATION;
var PROVIDER = process.env.AI_PROVIDER || "claude";
var MODEL = process.env.AI_MODEL || process.env.CLAUDE_MODEL || "claude:sonnet";
var ALLOWED_TOOLS = process.env.ALLOWED_TOOLS || "Read,Glob,Grep";
var READ_ONLY_AGENT = process.env.EVA_READ_ONLY_AGENT === "1";
var BLOCKING_QUESTIONS_ENABLED = RUN_ID === null && ENTITY_ID_FIELD === "chatId";
var CALLBACK_SCRIPT_FP = process.env.CALLBACK_SCRIPT_FP || "";
var DAEMON_OPTS_SIG = process.env.EVA_DAEMON_OPTS || "";
var CURSOR_TURN_WORKER_PROMPT_FILE = process.env.EVA_CURSOR_TURN_WORKER_PROMPT_FILE || "";
var CURSOR_TURN_WORKER_TURN_ID = process.env.EVA_CURSOR_TURN_WORKER_TURN_ID || "";
var parsedCursorWorkerLeaseGeneration = Number(
  process.env.EVA_CURSOR_TURN_WORKER_LEASE_GENERATION
);
var CURSOR_TURN_WORKER_LEASE_GENERATION = Number.isSafeInteger(
  parsedCursorWorkerLeaseGeneration
) ? parsedCursorWorkerLeaseGeneration : 0;
var IS_CURSOR_TURN_WORKER = CURSOR_TURN_WORKER_PROMPT_FILE.length > 0;
var SYSTEM_PROMPT = process.env.SYSTEM_PROMPT || "";
var PROMPT_FILE = "/tmp/design-prompt.txt";
var WORK_DIR = existsSync("/tmp/repo") ? "/tmp/repo" : existsSync("/workspace/repo") ? "/workspace/repo" : "/tmp/repo";
var WORKSPACE_ROOT = process.env.EVA_WORKSPACE_ROOT || null;
var LINKED_REPOS = parseLinkedReposEnv(process.env.EVA_LINKED_REPOS);
var REPO_CHECKOUT_DIRS = [
  WORK_DIR,
  ...LINKED_REPOS.map((repo) => repo.path)
];
var LINKED_REPOS_CWD_ROOT = process.env.EVA_LINKED_REPOS_CWD_ROOT === "1";
var AGENT_CWD = resolveAgentCwd(
  WORK_DIR,
  WORKSPACE_ROOT,
  LINKED_REPOS_CWD_ROOT
);
var NO_OUTPUT_TIMEOUT_MS = Number(
  process.env.CLAUDE_NO_OUTPUT_TIMEOUT_MS || "60000"
);
var NO_MESSAGE_TIMEOUT_MS = NO_OUTPUT_TIMEOUT_MS * 5;
var FIRST_EVENT_TIMEOUT_MS = Number(
  process.env.CLAUDE_FIRST_EVENT_TIMEOUT_MS || "90000"
);
var POST_TEXT_STALL_TIMEOUT_MS = Number(
  process.env.CLAUDE_POST_TEXT_STALL_TIMEOUT_MS || "90000"
);
var FIRST_ASSISTANT_EVENT_TIMEOUT_MS = Number(
  process.env.CLAUDE_FIRST_ASSISTANT_EVENT_TIMEOUT_MS || "120000"
);
var NO_OUTPUT_CHECK_INTERVAL_MS = 5e3;
var MAX_TOTAL_RUNTIME_MS = Number(
  process.env.CLAUDE_MAX_TOTAL_RUNTIME_MS || String(TURN_MAX_RUNTIME_MS)
);
var SCRIPT_STARTED_AT = Date.now();
var CALLBACK_HTTP_TIMEOUT_MS = Number(
  process.env.CALLBACK_HTTP_TIMEOUT_MS || "18000"
);
var CALLBACK_HTTP_MAX_RETRIES = Number(
  process.env.CALLBACK_HTTP_MAX_RETRIES || "4"
);
var CALLBACK_HTTP_RETRY_BASE_MS = 1e3;
var STREAMING_HEARTBEAT_MAX_RETRIES = Number(
  process.env.CALLBACK_STREAMING_HEARTBEAT_MAX_RETRIES || "4"
);
var HEARTBEAT_FATAL_BURST = Number(
  process.env.CALLBACK_HEARTBEAT_FATAL_BURST || "10"
);
var HEARTBEAT_FATAL_SLOW_COUNT = Number(
  process.env.CALLBACK_HEARTBEAT_FATAL_SLOW_COUNT || "8"
);
var HEARTBEAT_FATAL_SLOW_WINDOW_MS = Number(
  process.env.CALLBACK_HEARTBEAT_FATAL_SLOW_WINDOW_MS || "180000"
);
var HEARTBEAT_ABSOLUTE_MAX_FAILURES = Number(
  process.env.CALLBACK_HEARTBEAT_ABSOLUTE_MAX_FAILURES || "28"
);
var OUTPUT_BUFFER_MAX_BYTES = Number(
  process.env.CALLBACK_OUTPUT_BUFFER_MAX_BYTES || "2000000"
);
var READY_FILE = "/tmp/run-design.ready";
var RAW_LOG_FILE = "/tmp/run-design.raw.jsonl";
var DONE_FILE = "/tmp/run-design.done";
var CLAUDE_BASE_CONFIG_DIR = process.env.CLAUDE_BASE_CONFIG_DIR || "/home/eva/.claude";
var CLAUDE_RUNTIME_CONFIG_DIR = process.env.CLAUDE_RUNTIME_CONFIG_DIR || "/tmp/claude-config";
var CLAUDE_PERSIST_DIR = process.env.CLAUDE_PERSIST_DIR || "/home/eva/.claude-persist";
var CODEX_RUNTIME_HOME_DIR = process.env.CODEX_RUNTIME_HOME_DIR || "/tmp/codex-home";
var CODEX_PERSIST_DIR = process.env.CODEX_PERSIST_DIR || "/home/eva/.codex-persist";
var CODEX_BIN_PATH = process.env.CODEX_BIN_PATH || "/tmp/codex-cli/bin/codex";
var CODEX_STATE_FILE = "session-state.json";
var CODEX_LOCAL_STATE_FILE = CODEX_RUNTIME_HOME_DIR + "/" + CODEX_STATE_FILE;
var CODEX_PERSIST_STATE_FILE = CODEX_PERSIST_DIR + "/" + CODEX_STATE_FILE;
var CODEX_AUTH_FILE = CODEX_RUNTIME_HOME_DIR + "/auth.json";
var CODEX_PERSIST_AUTH_FILE = CODEX_PERSIST_DIR + "/auth.json";
var CODEX_AUTH_JSON = process.env.CODEX_AUTH_JSON || "";
var CODEX_AUTH_JSON_BASE64 = process.env.CODEX_AUTH_JSON_BASE64 || "";
var CODEX_CONFIG_TOML = process.env.CODEX_CONFIG_TOML || "";
var CODEX_CONFIG_TOML_BASE64 = process.env.CODEX_CONFIG_TOML_BASE64 || "";
var OPENCODE_RUNTIME_HOME_DIR = process.env.OPENCODE_RUNTIME_HOME_DIR || "/tmp/opencode-home";
var OPENCODE_PERSIST_DIR = process.env.OPENCODE_PERSIST_DIR || "/home/eva/.opencode-persist";
var OPENCODE_BIN_PATH = process.env.EVA_OPENCODE_BIN_PATH || "/tmp/opencode-cli/bin/opencode";
var OPENCODE_SERVER_PORT = Number(
  process.env.OPENCODE_SERVER_PORT || "4096"
);
var OPENCODE_STATE_FILE = "session-state.json";
var OPENCODE_LOCAL_STATE_FILE = OPENCODE_RUNTIME_HOME_DIR + "/" + OPENCODE_STATE_FILE;
var OPENCODE_PERSIST_STATE_FILE = OPENCODE_PERSIST_DIR + "/" + OPENCODE_STATE_FILE;
var OPENCODE_CONFIG_JSON = process.env.OPENCODE_CONFIG_JSON || "";
var OPENCODE_CONFIG_JSON_BASE64 = process.env.OPENCODE_CONFIG_JSON_BASE64 || "";
var OPENCODE_AUTH_DIR = "/home/eva/.local/share/opencode";
var OPENCODE_AUTH_FILE = OPENCODE_AUTH_DIR + "/auth.json";
var OPENCODE_PERSIST_AUTH_FILE = OPENCODE_PERSIST_DIR + "/auth.json";
var OPENCODE_AUTH_JSON = process.env.OPENCODE_AUTH_JSON || "";
var OPENCODE_AUTH_JSON_BASE64 = process.env.OPENCODE_AUTH_JSON_BASE64 || "";
var CURSOR_RUNTIME_HOME_DIR = process.env.CURSOR_RUNTIME_HOME_DIR || "/tmp/cursor-home";
var CURSOR_PERSIST_DIR = process.env.CURSOR_PERSIST_DIR || "/home/eva/.cursor-persist";
var CURSOR_STATE_FILE = "session-state.json";
var CURSOR_LOCAL_STATE_FILE = CURSOR_RUNTIME_HOME_DIR + "/" + CURSOR_STATE_FILE;
var CURSOR_PERSIST_STATE_FILE = CURSOR_PERSIST_DIR + "/" + CURSOR_STATE_FILE;
var CURSOR_SDK_STORE_DIR = CURSOR_PERSIST_DIR + "/sdk";
var CLAUDE_SESSION_PROJECT_DIR = WORK_DIR.replace(/\\//g, "-");
var CLAUDE_LOCAL_PROJECT_DIR = CLAUDE_RUNTIME_CONFIG_DIR + "/projects/" + CLAUDE_SESSION_PROJECT_DIR;
var CLAUDE_PERSIST_PROJECT_DIR = CLAUDE_PERSIST_DIR + "/projects/" + CLAUDE_SESSION_PROJECT_DIR;
var CLAUDE_STATE_FILE_NAME = "session-state.json";
var CLAUDE_LOCAL_STATE_FILE = CLAUDE_RUNTIME_CONFIG_DIR + "/" + CLAUDE_STATE_FILE_NAME;
var CLAUDE_PERSIST_STATE_FILE = CLAUDE_PERSIST_DIR + "/" + CLAUDE_STATE_FILE_NAME;
var CLAUDE_SYNC_TIMEOUT_MS = Number(
  process.env.CLAUDE_SYNC_TIMEOUT_MS || "10000"
);
var CLAUDE_SYNC_PER_FILE_TIMEOUT_SECONDS = Number(
  process.env.CLAUDE_SYNC_PER_FILE_TIMEOUT_SECONDS || "5"
);
var GH_TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";
if (GH_TOKEN) {
  process.env.GH_TOKEN = GH_TOKEN;
  process.env.GITHUB_TOKEN = GH_TOKEN;
}
process.env.GH_PROMPT_DISABLED = "1";
process.env.GH_NO_UPDATE_NOTIFIER = "1";
var REPO_ID = process.env.REPO_ID;
var PROVIDER_ACCOUNT_ID = process.env.PROVIDER_ACCOUNT_ID || "";
var REASONING_EFFORT = process.env.AI_REASONING_EFFORT || "";
var AI_THINKING_ENABLED = process.env.AI_THINKING_ENABLED || "";
var AI_CONTEXT_1M = process.env.AI_CONTEXT_1M || "";
var AI_FAST_MODE = process.env.AI_FAST_MODE || "";
var OUTPUT_SCHEMA_JSON = process.env.AI_OUTPUT_SCHEMA || "";
var CLAUDE_EFFORT_LEVELS = /* @__PURE__ */ new Set(["low", "medium", "high", "xhigh", "max"]);
var claudeEffort = PROVIDER === "claude" && CLAUDE_EFFORT_LEVELS.has(REASONING_EFFORT) ? REASONING_EFFORT : "";
var CODEX_REASONING_EFFORT = {
  off: "none",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "max"
};
var codexReasoningEffort = PROVIDER === "codex" ? CODEX_REASONING_EFFORT[REASONING_EFFORT] ?? "" : "";
var codexFastMode = PROVIDER === "codex" && AI_FAST_MODE === "1";
var cursorFastMode = PROVIDER === "cursor" && AI_FAST_MODE === "1";
var cursorUse1mContext = PROVIDER === "cursor" && AI_CONTEXT_1M === "1";
var claudeThinkingDisabled = PROVIDER === "claude" && AI_THINKING_ENABLED === "0";
var settingsJson = JSON.stringify({
  attribution: { commit: "", pr: "" }
});
var claudeModelBase = MODEL.startsWith("claude:") ? MODEL.slice("claude:".length) : MODEL;
var normalizedClaudeModel = PROVIDER === "claude" && AI_CONTEXT_1M === "1" ? \`\${claudeModelBase}[1m]\` : claudeModelBase;
var CLAUDE_AUTO_COMPACT_WINDOW_TOKENS = process.env.AUTO_COMPACT_WINDOW_TOKENS || "400000";
var normalizedCodexModel = MODEL.startsWith("codex:") ? MODEL.slice("codex:".length) : MODEL;
var normalizedOpencodeModel = MODEL.startsWith("opencode:") ? MODEL.slice("opencode:".length) : MODEL;
var CURSOR_REASONING_LEVELS = ["xhigh", "medium", "low", "high"];
function splitCursorModel(raw) {
  const unprefixed = raw.startsWith("cursor-grok-") ? raw.slice("cursor-".length) : raw;
  for (const level of CURSOR_REASONING_LEVELS) {
    const suffix = "-" + level;
    if (unprefixed.endsWith(suffix)) {
      return { base: unprefixed.slice(0, -suffix.length), level };
    }
  }
  return { base: unprefixed, level: "" };
}
var cursorModelRaw = MODEL.startsWith("cursor:") ? MODEL.slice("cursor:".length) : MODEL;
var cursorModelParts = splitCursorModel(cursorModelRaw);
var normalizedCursorModel = cursorModelParts.base;
var CURSOR_REASONING_EFFORT = {
  off: "",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "high"
};
var cursorReasoningLevel = PROVIDER === "cursor" && REASONING_EFFORT in CURSOR_REASONING_EFFORT ? CURSOR_REASONING_EFFORT[REASONING_EFFORT] : cursorModelParts.level;
var opencodeCommand = existsSync(OPENCODE_BIN_PATH) ? OPENCODE_BIN_PATH : "opencode";
var TOOL_STEP_TYPES = /* @__PURE__ */ new Set([
  "read",
  "search_files",
  "search_code",
  "write",
  "edit",
  "bash",
  "tool",
  "web_fetch",
  "web_search",
  "notebook",
  "subtask",
  "question",
  "todos"
]);
var completedLabels = {
  "Preparing Claude session...": "Prepared Claude session",
  "Preparing Codex session...": "Prepared Codex session",
  "Preparing Opencode session...": "Prepared Opencode session",
  "Preparing Cursor session...": "Prepared Cursor session",
  "Starting Claude CLI...": "Started Claude CLI",
  "Starting Codex SDK...": "Started Codex SDK",
  "Starting Opencode CLI...": "Started Opencode CLI",
  "Starting Cursor CLI...": "Started Cursor CLI",
  "Restoring Claude session...": "Restored Claude session",
  "Thinking...": "Thought",
  "Generating response...": "Generated response",
  "Streaming response...": "Streamed response",
  "Finalizing response...": "Finalized response",
  "Reading file...": "Read file",
  "Searching files...": "Searched files",
  "Searching code...": "Searched code",
  "Creating file...": "Created file",
  "Editing file...": "Edited file",
  "Running command...": "Ran command",
  "Running in background...": "Started background process",
  "Stopping background process...": "Stopped background process",
  "Using Skill...": "Used Skill",
  "Fetching URL...": "Fetched URL",
  "Searching web...": "Searched web",
  "Editing notebook...": "Edited notebook",
  "Running agent...": "Ran agent",
  "Updating tasks...": "Updated tasks",
  "Reading tasks...": "Read tasks",
  "Asking a question...": "Asked a question"
};

// packages/backend/callback-src/evaMcp.ts
import { existsSync as existsSync3, readFileSync as readFileSync2 } from "fs";
import { join } from "path";

// packages/backend/callback-src/utils.ts
import { spawnSync as spawnSync2 } from "child_process";
import {
  cpSync,
  existsSync as existsSync2,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync
} from "fs";

// packages/shared/src/redactSecrets.ts
var TOKEN_START = String.raw\`(?:(?<![A-Za-z0-9_])|(?<=%[0-9A-Fa-f]{2}))\`;
var KEY_BREAK = String.raw\`(?:\\s|\\\\[nr]|\\d{1,5}[\\t→:])\`;
var KEY_BODY = String.raw\`(?:\${KEY_BREAK}*[A-Za-z0-9+/]{16,}={0,2})+(?:\${KEY_BREAK}*[A-Za-z0-9+/]{1,15}={0,2}(?=\${KEY_BREAK}*-----END))?\`;
var KEY_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
var KEY_LINE_LENGTH = 40;
var SECRET_PATTERNS = [
  [/gh[spour]_[A-Za-z0-9_]+/g, "***"],
  [new RegExp(String.raw\`\${TOKEN_START}github_pat_[A-Za-z0-9_]+\`, "g"), "***"],
  [new RegExp(String.raw\`\${TOKEN_START}sk-[A-Za-z0-9_-]{10,}\\b\`, "g"), "***"],
  [new RegExp(String.raw\`\${TOKEN_START}AKIA[0-9A-Z]{16}\\b\`, "g"), "***"],
  [/(?<=\\bBearer\\s+)[A-Za-z0-9._~+/=-]{20,}/gi, "***"],
  [new RegExp(String.raw\`\${TOKEN_START}eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9._-]+\`, "g"), "***"],
  [new RegExp(String.raw\`(-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----)\${KEY_BODY}\`, "g"), "\$1***"],
  [new RegExp(String.raw\`MII[A-Za-z0-9+/]{3}IBA[AD]\${KEY_BODY}\`, "g"), "***"],
  [/(\\\\?"d\\\\?"\\s*:\\s*\\\\?")[A-Za-z0-9_-]{40,}/g, "\$1***"],
  [/\\/\\/([^/\\s:@]+):[^@\\s/]+@/g, "//\$1:***@"]
];
function beforeKeyBreaks(text, end) {
  let index = end;
  for (; ; ) {
    if (/[nr]/.test(text.charAt(index - 1)) && text.charAt(index - 2) === "\\\\") index -= 2;
    else if (/[\\s\\\\]/.test(text.charAt(index - 1))) index -= 1;
    else return index;
  }
}
function keyBodyStart(text, end) {
  let start = end;
  let foundKeyLine = false;
  for (; ; ) {
    const lineEnd = beforeKeyBreaks(text, start);
    let lineStart = lineEnd;
    while (/[A-Za-z0-9+/=]/.test(text.charAt(lineStart - 1))) lineStart -= 1;
    const isKeyLine = lineEnd - lineStart >= KEY_LINE_LENGTH;
    const isShortLastLine = start === end && lineEnd > lineStart;
    if (!isKeyLine && !isShortLastLine) return foundKeyLine ? start : end;
    foundKeyLine ||= isKeyLine;
    start = lineStart;
  }
}
function redactKeyTails(text) {
  let out = "";
  let from = 0;
  for (const { index } of text.matchAll(KEY_END)) {
    const start = Math.max(from, keyBodyStart(text, index));
    out += text.slice(from, start) + (start < index ? "***" : "");
    from = index;
  }
  return out + text.slice(from);
}
function redactSecrets(text) {
  let out = redactKeyTails(text);
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

// packages/backend/callback-src/runtime/gitExec.ts
import { spawnSync } from "child_process";

// packages/shared/src/gitDefaults.ts
var AUTO_PUBLISH_BRANCH_GIT_CONFIG = "eva.autoPublishBranch";
var CHAT_BRANCH_GIT_CONFIG = "eva.chatBranch";
var READ_ONLY_CHECKOUT_GIT_CONFIG = "eva.readOnlyCheckout";
var COMMIT_EXCLUDE_PATHSPECS = [
  ":!*.png",
  ":!*.jpg",
  ":!*.jpeg",
  ":!*.gif",
  ":!*.webp",
  ":!*.webm",
  ":!*.mp4",
  ":!*.mov",
  ":!screenshots/",
  ":!recordings/",
  ":!plan.md"
];

// packages/backend/callback-src/runtime/gitExec.ts
var GIT_STEP_TIMEOUT_MS = 2e4;
function git(args, {
  cwd = WORK_DIR,
  timeoutMs = GIT_STEP_TIMEOUT_MS
} = {}) {
  const result = spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    timeout: timeoutMs,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
  });
  const stdout = (result.stdout || "").trim();
  const out = ((result.stdout || "") + (result.stderr || "")).trim();
  return { ok: result.status === 0, out, stdout };
}
function readCurrentBranch(options = {}) {
  const result = git(["rev-parse", "--abbrev-ref", "HEAD"], options);
  return result.ok ? result.stdout : "";
}
function readGitConfig(key) {
  const value = git(["config", "--get", key]);
  return value.ok ? value.stdout : "";
}
function isReadOnlyCheckout() {
  return readGitConfig(READ_ONLY_CHECKOUT_GIT_CONFIG) === "true";
}

// packages/backend/callback-src/parse/questionInput.ts
function parseQuestionOptions(value) {
  if (!Array.isArray(value)) return [];
  const options = [];
  for (const raw of value) {
    if (!isJsonObject(raw)) continue;
    if (typeof raw.label !== "string" || !raw.label) continue;
    options.push({
      label: raw.label,
      description: typeof raw.description === "string" && raw.description ? raw.description : void 0
    });
  }
  return options;
}
function parseQuestionInput(input) {
  if (!Array.isArray(input.questions)) return void 0;
  const questions = [];
  for (const raw of input.questions) {
    if (!isJsonObject(raw)) continue;
    if (typeof raw.question !== "string" || !raw.question) continue;
    questions.push({
      question: raw.question,
      header: typeof raw.header === "string" && raw.header ? raw.header : void 0,
      multiSelect: raw.multiSelect === true ? true : void 0,
      options: parseQuestionOptions(raw.options)
    });
  }
  return questions.length > 0 ? questions : void 0;
}

// packages/backend/callback-src/runtime/state.ts
function nonEmptyString(value) {
  return typeof value === "string" && value ? value : void 0;
}
function parsePriorOutput(value) {
  if (!isJsonObject(value) || typeof value.text !== "string") {
    return void 0;
  }
  return {
    text: value.text,
    exitCode: typeof value.exitCode === "number" ? value.exitCode : void 0,
    truncated: value.truncated === true ? true : void 0
  };
}
function parsePriorEdits(values) {
  const edits = [];
  for (const edit of values) {
    if (!isJsonObject(edit)) continue;
    if (typeof edit.oldText !== "string" || typeof edit.newText !== "string") {
      continue;
    }
    edits.push({ oldText: edit.oldText, newText: edit.newText });
  }
  return edits.length > 0 ? edits : void 0;
}
function parsePriorFiles(values) {
  const files = [];
  for (const file of values) {
    const trimmed = trimmedString(file);
    if (trimmed) {
      files.push(trimmed);
    }
  }
  return files.length > 0 ? files : void 0;
}
function parsePriorTodos(values) {
  const todos = [];
  for (const item of values) {
    if (!isJsonObject(item)) continue;
    if (typeof item.content !== "string" || !item.content) continue;
    const status = item.status === "in_progress" || item.status === "completed" ? item.status : "pending";
    todos.push({ content: item.content, status });
  }
  return todos.length > 0 ? todos : void 0;
}
function parsePriorAnswers(value) {
  const answers = {};
  for (const [question, answer] of Object.entries(value)) {
    if (typeof answer === "string") {
      answers[question] = answer;
    }
  }
  return Object.keys(answers).length > 0 ? answers : void 0;
}
function addPriorStepPayload(step, value) {
  const output = parsePriorOutput(value.output);
  if (output) step.output = output;
  const edits = Array.isArray(value.edits) ? parsePriorEdits(value.edits) : void 0;
  if (edits) step.edits = edits;
  const files = Array.isArray(value.files) ? parsePriorFiles(value.files) : void 0;
  if (files) step.files = files;
  const todos = Array.isArray(value.todos) ? parsePriorTodos(value.todos) : void 0;
  if (todos) step.todos = todos;
  const questions = Array.isArray(value.questions) ? parseQuestionInput({ questions: value.questions }) : void 0;
  if (questions) step.questions = questions;
  const answers = isJsonObject(value.answers) ? parsePriorAnswers(value.answers) : void 0;
  if (answers) step.answers = answers;
}
function parsePriorStep(value) {
  if (!isJsonObject(value)) {
    return null;
  }
  const label = value.label;
  const type = value.type;
  if (typeof label !== "string" || typeof type !== "string") {
    return null;
  }
  if (type === "thinking" || type === "reasoning" || type === "response") {
    return null;
  }
  const detail = value.detail;
  const path3 = value.path;
  const step = {
    type,
    label,
    detail: typeof detail === "string" ? detail : void 0,
    path: typeof path3 === "string" ? path3 : void 0,
    status: "complete"
  };
  const toolUseId = trimmedString(value.toolUseId);
  if (toolUseId) step.toolUseId = toolUseId;
  const parentToolUseId = trimmedString(value.parentToolUseId);
  if (parentToolUseId) step.parentToolUseId = parentToolUseId;
  const command = nonEmptyString(value.command);
  if (command) step.command = command;
  const contentPreview = nonEmptyString(value.contentPreview);
  if (contentPreview) step.contentPreview = contentPreview;
  if (value.isError === true) {
    step.isError = true;
  }
  if (typeof value.durationMs === "number" && Number.isFinite(value.durationMs)) {
    step.durationMs = value.durationMs;
  }
  addPriorStepPayload(step, value);
  return step;
}
var callbackState = {
  accumulatedSteps: [],
  transientThinkingStep: null,
  pendingQuestionData: "",
  lastStepType: "",
  rawOutput: "",
  rawLogStream: null,
  rawLogStreamFailed: false,
  rawLogBytesWritten: 0,
  lastProcessed: 0,
  lastStreamingSentAt: Date.now(),
  lastSentPayload: "",
  lastSentContent: "",
  parsedStreamEventCount: 0,
  realtimeOutputBuffer: "",
  activeClaudeSessionId: process.env.CLAUDE_SESSION_ID || "",
  activeCodexThreadId: "",
  activeOpencodeSessionId: "",
  opencodeFinalMessageId: "",
  activeCursorSessionId: "",
  resultEventSeen: false,
  activeClaudeSessionMode: "none",
  waitingForFirstAssistantEvent: false,
  claudeInitAt: 0,
  activeAttemptStartedAt: 0,
  firstAssistantEventAt: 0,
  pendingTiming: null,
  deltaAt: 0,
  sentToolDuration: false,
  firstRuntimeText: null,
  firstTextBlockAt: 0,
  currentStreamedContent: "",
  streamedAssistantTextThisMessage: false,
  pendingParagraphBreak: false,
  fatalHeartbeatErrorMessage: "",
  consecutiveHeartbeatFailures: 0,
  heartbeatFailureStreakStartedAt: 0,
  inFlightToolUses: 0,
  inFlightToolIds: /* @__PURE__ */ new Set(),
  cursorKnownToolIds: /* @__PURE__ */ new Set(),
  cursorTerminalToolIds: /* @__PURE__ */ new Set(),
  todoState: [],
  questionAnswers: /* @__PURE__ */ new Map(),
  awaitingQuestionAnswer: false,
  usageLimitSnapshot: null,
  lastReportedUsageLimits: "",
  lastReportedUsageLimitsAt: 0,
  doneFileWritten: false,
  flushInProgress: false,
  pingInProgress: false,
  pingStartedAt: 0,
  callbackReady: false,
  streamingLoopsStopped: false,
  stderrOutput: ""
};
try {
  const priorRaw = process.env.PRIOR_STEPS;
  if (priorRaw) {
    const prior = JSON.parse(priorRaw);
    if (Array.isArray(prior)) {
      for (const s of prior) {
        const step = parsePriorStep(s);
        if (step) callbackState.accumulatedSteps.push(step);
      }
    }
  }
} catch {
}
function shiftLastProcessed(trimAmount) {
  callbackState.lastProcessed = Math.max(
    0,
    callbackState.lastProcessed - trimAmount
  );
}
function appendRawOutputChunk(text) {
  callbackState.rawOutput += text;
}
function trimRawOutputHead(maxBytes) {
  if (callbackState.rawOutput.length <= maxBytes) return 0;
  const trimAmount = callbackState.rawOutput.length - maxBytes;
  callbackState.rawOutput = callbackState.rawOutput.slice(trimAmount);
  return trimAmount;
}
function incrementRawLogBytesWritten(n) {
  callbackState.rawLogBytesWritten += n;
}
function setRawLogStreamFailed(value) {
  callbackState.rawLogStreamFailed = value;
}
function assignRawLogStream(stream) {
  callbackState.rawLogStream = stream;
}
function resetDaemonTurnStreamingState() {
  callbackState.firstRuntimeText = null;
  callbackState.pendingTiming = null;
  callbackState.deltaAt = 0;
  callbackState.sentToolDuration = false;
  callbackState.accumulatedSteps.length = 0;
  callbackState.currentStreamedContent = "";
  callbackState.streamedAssistantTextThisMessage = false;
  callbackState.pendingParagraphBreak = false;
  callbackState.resultEventSeen = false;
  callbackState.rawOutput = "";
  callbackState.lastProcessed = 0;
  callbackState.realtimeOutputBuffer = "";
  callbackState.inFlightToolUses = 0;
  callbackState.inFlightToolIds.clear();
  callbackState.pendingQuestionData = "";
  callbackState.todoState.length = 0;
  callbackState.lastStepType = "thinking";
}
function resetAttemptState() {
  callbackState.firstRuntimeText = null;
  callbackState.pendingTiming = null;
  callbackState.deltaAt = 0;
  callbackState.sentToolDuration = false;
  callbackState.transientThinkingStep = null;
  callbackState.realtimeOutputBuffer = "";
  callbackState.resultEventSeen = false;
  callbackState.waitingForFirstAssistantEvent = false;
  callbackState.claudeInitAt = 0;
  callbackState.currentStreamedContent = "";
  callbackState.firstAssistantEventAt = 0;
  callbackState.firstTextBlockAt = 0;
  callbackState.fatalHeartbeatErrorMessage = "";
  callbackState.heartbeatFailureStreakStartedAt = 0;
  callbackState.inFlightToolUses = 0;
  callbackState.inFlightToolIds.clear();
  callbackState.cursorKnownToolIds.clear();
  callbackState.cursorTerminalToolIds.clear();
  callbackState.questionAnswers.clear();
}

// packages/backend/callback-src/utils.ts
function narrowJsonValue(value) {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    const items = [];
    for (const item of value) {
      if (typeof item !== "object" && typeof item !== "string" && typeof item !== "number" && typeof item !== "boolean" && item !== null) {
        return null;
      }
      const narrowed = narrowJsonValue(item);
      if (narrowed === null && item !== null) return null;
      items.push(narrowed);
    }
    return items;
  }
  const obj = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "object" && typeof entry !== "string" && typeof entry !== "number" && typeof entry !== "boolean" && entry !== null) {
      return null;
    }
    const narrowed = narrowJsonValue(entry);
    if (narrowed === null && entry !== null) return null;
    obj[key] = narrowed;
  }
  return obj;
}
function log(msg) {
  const line = "[callback " + (/* @__PURE__ */ new Date()).toISOString() + "] " + redactSecrets(msg) + "\\n";
  console.error(line.trim());
  try {
    writeFileSync("/tmp/callback-debug.log", line, { flag: "a" });
  } catch {
  }
}
function asJsonObject(value) {
  return isJsonObject(value) ? value : {};
}
function tryParseJson(text) {
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed === "string" || typeof parsed === "number" || typeof parsed === "boolean" || typeof parsed === "object") {
      return narrowJsonValue(parsed);
    }
    return null;
  } catch {
    return null;
  }
}
function tryParseJsonObject(text) {
  const parsed = tryParseJson(text);
  return isJsonObject(parsed) ? parsed : null;
}
function readStringField(obj, keys) {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}
function readTurnPrompt() {
  return readFileSync(PROMPT_FILE, "utf8");
}
function withSystemPrompt(prompt) {
  return SYSTEM_PROMPT ? SYSTEM_PROMPT + "\\n\\n" + prompt : prompt;
}
async function readResponseJson(res) {
  const parsed = await res.json();
  if (parsed === null || typeof parsed === "string" || typeof parsed === "number" || typeof parsed === "boolean" || typeof parsed === "object") {
    return narrowJsonValue(parsed);
  }
  return null;
}
function shortenPath(p) {
  const parts = p.replace(/\\\\/g, "/").split("/");
  if (parts.length <= 4) return parts.join("/");
  return ".../" + parts.slice(-3).join("/");
}
function copyFileIfPresent(sourcePath, targetPath, label) {
  const copyScript = "if [ -f " + JSON.stringify(sourcePath) + " ]; then timeout " + String(CLAUDE_SYNC_PER_FILE_TIMEOUT_SECONDS) + " cp -f " + JSON.stringify(sourcePath) + " " + JSON.stringify(targetPath) + " || true; fi";
  runTimedBashSync(copyScript, label);
}
function decodeBase64(value) {
  return Buffer.from(value, "base64").toString("utf8");
}
function runTimedBashSync(script, label) {
  const result = spawnSync2("bash", ["-lc", script], {
    encoding: "utf8",
    env: { ...process.env },
    timeout: CLAUDE_SYNC_TIMEOUT_MS
  });
  const timedOut = result.signal === "SIGTERM" || result.signal === "SIGKILL";
  if (result.error || timedOut || result.status !== 0) {
    const stderr = (result.stderr || "").trim();
    const stdout = (result.stdout || "").trim();
    log(
      label + " failed (status=" + String(result.status) + ", signal=" + String(result.signal || "none") + "): " + (result.error ? String(result.error) : stderr || stdout || "unknown error")
    );
    return false;
  }
  return true;
}
function readGitHeadSha(dir = WORK_DIR) {
  const result = git(["rev-parse", "HEAD"], {
    cwd: dir,
    timeoutMs: CLAUDE_SYNC_TIMEOUT_MS
  });
  return result.ok ? result.stdout : "";
}
function copyBaseClaudeConfig() {
  const startedAt = Date.now();
  if (!existsSync2(CLAUDE_BASE_CONFIG_DIR)) {
    log("copyBaseClaudeConfig skipped: base config dir missing");
    return;
  }
  mkdirSync(CLAUDE_RUNTIME_CONFIG_DIR, { recursive: true });
  for (const entry of readdirSync(CLAUDE_BASE_CONFIG_DIR, {
    withFileTypes: true
  })) {
    if (entry.name === "projects") {
      continue;
    }
    const sourcePath = CLAUDE_BASE_CONFIG_DIR + "/" + entry.name;
    const targetPath = CLAUDE_RUNTIME_CONFIG_DIR + "/" + entry.name;
    try {
      cpSync(sourcePath, targetPath, { force: true, recursive: true });
    } catch (error) {
      log("copyBaseClaudeConfig skipped " + entry.name + ": " + String(error));
    }
  }
  log(
    "copyBaseClaudeConfig finished in " + String(Date.now() - startedAt) + "ms"
  );
}
function isSafeClaudeSessionId(sessionId) {
  return /^[A-Za-z0-9._-]+\$/.test(sessionId) && !/^\\.+\$/.test(sessionId);
}
function logTranscriptStats(sessionId, label) {
  if (!isSafeClaudeSessionId(sessionId)) {
    log(label + ": no valid session id");
    return;
  }
  const transcriptPath = buildClaudeTranscriptPath(
    CLAUDE_LOCAL_PROJECT_DIR,
    sessionId
  );
  if (!existsSync2(transcriptPath)) {
    log(label + ": transcript missing (" + transcriptPath + ")");
    return;
  }
  try {
    const content = readFileSync(transcriptPath, "utf8");
    const lineCount = content.length === 0 ? 0 : content.split("\\n").length;
    const byteSize = statSync(transcriptPath).size;
    log(
      label + ": sessionId=" + sessionId + " bytes=" + String(byteSize) + " lines=" + String(lineCount)
    );
  } catch (error) {
    log(label + ": failed to inspect transcript: " + String(error));
  }
}
function buildClaudeTranscriptPath(projectDir, sessionId) {
  if (!isSafeClaudeSessionId(sessionId)) {
    throw new Error("Invalid Claude session id");
  }
  return projectDir + "/" + sessionId + ".jsonl";
}
function attemptElapsedMs() {
  return callbackState.activeAttemptStartedAt > 0 ? Date.now() - callbackState.activeAttemptStartedAt : 0;
}
function elapsedAttemptMs() {
  return attemptElapsedMs();
}

// packages/backend/callback-src/evaMcp.ts
var EVA_CONNECTOR_MCP_ENV = "EVA_CONNECTOR_MCP";
function buildEvaMcpServers({
  auth,
  baseUrl
}) {
  if (!auth || !baseUrl) return {};
  return {
    eva: {
      type: "http",
      url: \`\${baseUrl}/mcp\`,
      headers: { Authorization: \`Bearer \${auth}\` }
    }
  };
}
function connectorServer(entry) {
  return {
    type: "http",
    url: entry.url,
    headers: { Authorization: \`Bearer \${entry.auth}\` }
  };
}
function stringField(value, key) {
  const field = value[key];
  return typeof field === "string" && field.length > 0 ? field : null;
}
function parseConnectorMcpEntries(text) {
  const parsed = text ? tryParseJson(text) : null;
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item) => {
    if (!isJsonObject2(item)) return [];
    const name = stringField(item, "name");
    const url = stringField(item, "url");
    const auth = stringField(item, "auth");
    if (!name || !url || !auth) return [];
    return [
      {
        name,
        label: stringField(item, "label") ?? name,
        url,
        auth
      }
    ];
  });
}
function consumeEvaMcpEnvironment(env) {
  const evaAuth = env.EVA_MCP_AUTH;
  const evaBase = env.EVA_MCP_BASE_URL;
  const connectorText = env[EVA_CONNECTOR_MCP_ENV];
  delete env.EVA_MCP_AUTH;
  delete env.EVA_MCP_BASE_URL;
  delete env[EVA_CONNECTOR_MCP_ENV];
  const servers = buildEvaMcpServers({
    auth: evaAuth,
    baseUrl: evaBase
  });
  for (const entry of parseConnectorMcpEntries(connectorText)) {
    if (entry.name !== "eva") servers[entry.name] = connectorServer(entry);
  }
  return {
    servers,
    workerHandoffEnv: {
      ...evaAuth && evaBase ? { EVA_MCP_AUTH: evaAuth, EVA_MCP_BASE_URL: evaBase } : {},
      ...connectorText ? { [EVA_CONNECTOR_MCP_ENV]: connectorText } : {}
    }
  };
}
function isJsonObject2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var SkipServer = class extends Error {
};
function substituteVars(value, env) {
  return value.replace(/\\\$\\{([A-Za-z_][A-Za-z0-9_]*)\\}/g, (_, name) => {
    const resolved = env[name];
    if (!resolved) throw new SkipServer("missing env var " + name);
    return resolved;
  });
}
function stringRecord(value, field, env) {
  if (value === void 0) return {};
  if (!isJsonObject2(value)) throw new SkipServer(field + " must be an object");
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "string") {
      throw new SkipServer(field + "." + key + " must be a string");
    }
    out[key] = substituteVars(entry, env);
  }
  return out;
}
function parseRepoMcpServer(raw, env) {
  if (!isJsonObject2(raw)) throw new SkipServer("entry must be an object");
  const { type, url, command, args } = raw;
  const kind = type ?? (command !== void 0 ? "stdio" : url !== void 0 ? "http" : "");
  if (kind === "http" || kind === "sse") {
    if (typeof url !== "string") throw new SkipServer("url must be a string");
    return {
      type: kind,
      url: substituteVars(url, env),
      headers: stringRecord(raw.headers, "headers", env)
    };
  }
  if (kind === "stdio") {
    if (typeof command !== "string") {
      throw new SkipServer("command must be a string");
    }
    if (args !== void 0 && !Array.isArray(args)) {
      throw new SkipServer("args must be an array");
    }
    return {
      type: "stdio",
      command: substituteVars(command, env),
      args: (args ?? []).map((arg) => {
        if (typeof arg !== "string") throw new SkipServer("args must be strings");
        return substituteVars(arg, env);
      }),
      env: stringRecord(raw.env, "env", env)
    };
  }
  throw new SkipServer("unsupported type " + JSON.stringify(type));
}
function parseRepoMcpConfig(text, env) {
  const parsed = tryParseJson(text);
  if (!isJsonObject2(parsed) || !isJsonObject2(parsed.mcpServers)) {
    return {
      servers: {},
      warnings: ["invalid JSON or missing mcpServers object"]
    };
  }
  const servers = {};
  const warnings = [];
  for (const [name, raw] of Object.entries(parsed.mcpServers)) {
    try {
      servers[name] = parseRepoMcpServer(raw, env);
    } catch (error) {
      if (!(error instanceof SkipServer)) throw error;
      warnings.push("skipped server " + name + ": " + error.message);
    }
  }
  return { servers, warnings };
}
function mergeRepoMcpServers(evaServers, repoServers) {
  const kept = {};
  const warnings = [];
  for (const [name, server] of Object.entries(repoServers)) {
    if (name === "eva" || name in evaServers) {
      warnings.push("skipped server " + name + ": Eva provides " + name);
    } else {
      kept[name] = server;
    }
  }
  return { servers: { ...kept, ...evaServers }, warnings };
}
var REPO_MCP_PATH = join(WORK_DIR, ".eva", "mcp.json");
var hasRepoMcpFile = existsSync3(REPO_MCP_PATH);
function loadRepoMcpServers(evaServers) {
  if (!hasRepoMcpFile) return evaServers;
  let text;
  try {
    text = readFileSync2(REPO_MCP_PATH, "utf8");
  } catch (error) {
    log(".eva/mcp.json unreadable: " + String(error));
    return evaServers;
  }
  const repo = parseRepoMcpConfig(text, process.env);
  const merged = mergeRepoMcpServers(evaServers, repo.servers);
  for (const warning of [...repo.warnings, ...merged.warnings]) {
    log(".eva/mcp.json: " + warning);
  }
  return merged.servers;
}
var consumed = consumeEvaMcpEnvironment(process.env);
var evaMcpServers = READ_ONLY_AGENT ? {} : loadRepoMcpServers(consumed.servers);
var evaMcpWorkerHandoffEnv = consumed.workerHandoffEnv;
var hasEvaMcpConfig = Object.keys(evaMcpServers).length > 0;

// packages/backend/callback-src/providers/claudeSdkDaemon.ts
import { readdirSync as readdirSync4 } from "fs";
import { homedir } from "os";

// packages/backend/callback-src/providers/daemonPaths.ts
function resolveDaemonPaths(entityIdField = ENTITY_ID_FIELD, entityId = ENTITY_ID) {
  const field = entityIdField ?? "sessionId";
  const id = entityId ?? "";
  const suffix = \`\${field}-\${id}\`;
  return {
    pid: \`/tmp/eva-daemon.\${suffix}.pid\`,
    entity: \`/tmp/eva-daemon.\${suffix}.entity\`,
    opts: \`/tmp/eva-daemon.\${suffix}.opts\`
  };
}

// packages/backend/callback-src/runtime/turnLease.ts
var turnOwnership = TURN_ID !== null && TURN_LEASE_GENERATION !== null ? {
  status: "owned",
  owner: "provider",
  turnLease: { turnId: TURN_ID, leaseGeneration: TURN_LEASE_GENERATION }
} : { status: "idle" };
var terminalReason = null;
function getTurnOwnership() {
  return turnOwnership;
}
function beginTurnOwnership(owner, turnLease) {
  turnOwnership = { status: "owned", owner, turnLease };
  terminalReason = null;
}
function endTurnOwnership() {
  turnOwnership = { status: "idle" };
  terminalReason = null;
}
function releaseTurnLeaseForCompletion() {
  endTurnOwnership();
}
function getCurrentTurnLease() {
  return turnOwnership.status === "owned" ? turnOwnership.turnLease : null;
}
function canSendTurnHeartbeat(ownership) {
  return ownership.status === "owned";
}
function appendCurrentTurnLease(args) {
  const identity = getCurrentTurnLease();
  if (identity === null) return;
  args.turnId = identity.turnId;
  args.leaseGeneration = identity.leaseGeneration;
}
function getLeaseTerminalReason() {
  return terminalReason;
}
function isSameTurnLease(a, b) {
  if (b === null) return false;
  return a.turnId === b.turnId && a.leaseGeneration === b.leaseGeneration;
}
function decideTurnLeaseExit(input) {
  if (input.terminalReason === null) return { action: "continue" };
  if (input.exitScheduled) return { action: "wait" };
  return { action: "exit", reason: input.terminalReason };
}
function parseTerminalReason(value) {
  if (value === "unknown_turn" || value === "closed" || value === "superseded" || value === "timeout" || value === "cancelled") {
    return value;
  }
  return null;
}
function noteHeartbeatResponse(response, sentUnder) {
  if (terminalReason !== null) return true;
  let parsed;
  if (typeof response === "string") {
    try {
      parsed = JSON.parse(response);
    } catch {
      return false;
    }
  } else {
    parsed = response;
  }
  if (!isJsonObject(parsed)) {
    return false;
  }
  const responseValue = parsed.value;
  const payload = typeof responseValue === "object" && responseValue !== null && !Array.isArray(responseValue) ? responseValue : parsed;
  const lease = payload.lease;
  if (!isJsonObject(lease)) {
    return false;
  }
  if (lease.status !== "terminal") return false;
  const reason = parseTerminalReason(lease.reason) ?? "closed";
  const current = getCurrentTurnLease();
  if (!isSameTurnLease(sentUnder, current)) {
    log(
      "stale turn lease verdict ignored (" + reason + ") sentUnder=" + sentUnder.turnId + " current=" + String(current?.turnId)
    );
    return false;
  }
  terminalReason = reason;
  log("turn lease terminal (" + reason + ") turnId=" + String(current?.turnId));
  return true;
}

// packages/backend/callback-src/runtime/vmMemory.ts
import { readFileSync as readFileSync3, readdirSync as readdirSync2, statSync as statSync2, writeFileSync as writeFileSync2 } from "fs";
var VM_MEMORY_SAMPLE_INTERVAL_MS = 3e4;
var lastSampleAt = 0;
function parseMeminfo(text) {
  const kb = (key) => {
    const match = new RegExp(\`^\${key}:\\\\s+(\\\\d+) kB\$\`, "m").exec(text);
    return match ? Number(match[1]) : null;
  };
  const total = kb("MemTotal");
  const available = kb("MemAvailable");
  const swapTotal = kb("SwapTotal");
  const swapFree = kb("SwapFree");
  if (total === null || available === null || swapTotal === null || swapFree === null) {
    return null;
  }
  return {
    memTotalMb: Math.round(total / 1024),
    memAvailableMb: Math.round(available / 1024),
    swapTotalMb: Math.round(swapTotal / 1024),
    swapUsedMb: Math.round((swapTotal - swapFree) / 1024)
  };
}
function parseOomKills(vmstat) {
  const match = /^oom_kill (\\d+)\$/m.exec(vmstat);
  return match ? Number(match[1]) : null;
}
function readVmMemory() {
  try {
    return parseMeminfo(readFileSync3("/proc/meminfo", "utf8"));
  } catch {
    return null;
  }
}
function readOomKills() {
  try {
    return parseOomKills(readFileSync3("/proc/vmstat", "utf8"));
  } catch {
    return null;
  }
}
function appendVmMemory(body, now = Date.now()) {
  if (now - lastSampleAt < VM_MEMORY_SAMPLE_INTERVAL_MS) return;
  const sample = readVmMemory();
  if (sample === null) return;
  lastSampleAt = now;
  body.set("memTotalMb", String(sample.memTotalMb));
  body.set("memAvailableMb", String(sample.memAvailableMb));
  body.set("swapUsedMb", String(sample.swapUsedMb));
  const oomKills = readOomKills();
  if (oomKills !== null) body.set("oomKills", String(oomKills));
  if (memoryGuardKills > 0) {
    body.set("memGuardKills", String(memoryGuardKills));
    body.set("memGuardVictim", lastMemoryGuardVictim);
  }
}
var LOW_MEMORY_AVAILABLE_MB = 1024;
function isLowMemory(sample) {
  return sample.memAvailableMb < LOW_MEMORY_AVAILABLE_MB || sample.swapTotalMb > 0 && sample.swapUsedMb * 2 > sample.swapTotalMb;
}
var lowMemoryReported = false;
function lowMemoryNotice(sample = readVmMemory()) {
  if (sample === null) return null;
  const alreadyReported = lowMemoryReported;
  lowMemoryReported = isLowMemory(sample);
  if (!lowMemoryReported || alreadyReported) return null;
  return [
    \`Eva: this sandbox is low on memory (\${sample.memAvailableMb} MB RAM free, \${sample.swapUsedMb} of \${sample.swapTotalMb} MB swap used).\`,
    "A memory-heavy command now can freeze the VM and end this turn.",
    "Avoid full-repo type checks, builds and test suites; check one package or file instead.",
    "Never start a second dev server."
  ].join(" ");
}
var MEMORY_GUARD_INTERVAL_MS = 2e3;
var MEMORY_GUARD_COOLDOWN_MS = 1e4;
var CRITICAL_MEMORY_AVAILABLE_MB = 256;
var MIN_VICTIM_RSS_MB = 200;
var SANDBOX_WIDE_GUARD_COOLDOWN_STAMP = "/tmp/eva-memory-guard-kill";
var memoryGuardKills = 0;
var lastMemoryGuardVictim = "";
function isCriticalMemory(sample) {
  return sample.memAvailableMb < CRITICAL_MEMORY_AVAILABLE_MB && sample.swapUsedMb * 10 >= sample.swapTotalMb * 9;
}
function rankOomVictims(candidates, protectedPids) {
  return candidates.filter(
    (candidate) => !protectedPids.has(candidate.pid) && candidate.oomScore > 0 && candidate.rssMb >= MIN_VICTIM_RSS_MB
  ).sort((a, b) => b.oomScore - a.oomScore);
}
function readOomCandidate(pid) {
  try {
    const status = readFileSync3(\`/proc/\${pid}/status\`, "utf8");
    const rss = /^VmRSS:\\s+(\\d+) kB\$/m.exec(status);
    if (!rss) return null;
    return {
      pid,
      name: readFileSync3(\`/proc/\${pid}/comm\`, "utf8").trim(),
      oomScore: Number(readFileSync3(\`/proc/\${pid}/oom_score\`, "utf8").trim()),
      rssMb: Math.round(Number(rss[1]) / 1024)
    };
  } catch {
    return null;
  }
}
function readOomCandidates() {
  let entries;
  try {
    entries = readdirSync2("/proc");
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    if (!/^\\d+\$/.test(entry)) return [];
    const candidate = readOomCandidate(Number(entry));
    return candidate ? [candidate] : [];
  });
}
function killWorstProcess(sample) {
  const victims = rankOomVictims(
    readOomCandidates(),
    /* @__PURE__ */ new Set([1, process.pid])
  );
  for (const victim of victims) {
    try {
      process.kill(victim.pid, "SIGKILL");
    } catch {
      continue;
    }
    memoryGuardKills += 1;
    lastMemoryGuardVictim = victim.name;
    log(
      \`memory guard killed pid=\${victim.pid} name=\${victim.name} rssMb=\${victim.rssMb} oomScore=\${victim.oomScore} memAvailableMb=\${sample.memAvailableMb} swapUsedMb=\${sample.swapUsedMb}/\${sample.swapTotalMb}\`
    );
    return victim.name;
  }
  return null;
}
function startMemoryGuard() {
  const timer = setInterval(() => {
    const sample = readVmMemory();
    if (sample === null || !isCriticalMemory(sample)) return;
    if (Date.now() - lastGuardKillAt() < MEMORY_GUARD_COOLDOWN_MS) return;
    const victimName = killWorstProcess(sample);
    if (victimName === null) return;
    try {
      writeFileSync2(SANDBOX_WIDE_GUARD_COOLDOWN_STAMP, victimName);
    } catch {
    }
  }, MEMORY_GUARD_INTERVAL_MS);
  timer.unref();
}
function lastGuardKillAt() {
  try {
    return statSync2(SANDBOX_WIDE_GUARD_COOLDOWN_STAMP).mtimeMs;
  } catch {
    return 0;
  }
}
var lastReportedKillAt = Date.now();
function memoryKillNotice() {
  const killedAt = lastGuardKillAt();
  if (killedAt <= lastReportedKillAt) return null;
  lastReportedKillAt = killedAt;
  let victimName = "";
  try {
    victimName = readFileSync3(SANDBOX_WIDE_GUARD_COOLDOWN_STAMP, "utf8");
  } catch {
  }
  return \`Eva stopped the process \${victimName || "(unknown)"} because this sandbox was about to run out of memory. If it was your command, run it on one package or file instead. If it was the dev server, Eva restarts it.\`;
}

// packages/backend/callback-src/http/convexClient.ts
function appendTurnLease(body, identity) {
  if (identity === null) return;
  body.set("turnId", identity.turnId);
  body.set("leaseGeneration", String(identity.leaseGeneration));
  if (!body.has("timing") && callbackState.pendingTiming) {
    body.set("timing", callbackState.pendingTiming.name);
    body.set("elapsed", String(callbackState.pendingTiming.value));
    callbackState.pendingTiming = null;
  }
}
async function fetchWithTimeout(url, options, timeoutMs = CALLBACK_HTTP_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}
function buildRetryDelayMs(attempt) {
  const exponential = Math.pow(2, attempt - 1) * CALLBACK_HTTP_RETRY_BASE_MS;
  const jitter = Math.floor(Math.random() * 500);
  return exponential + jitter;
}
async function withRetries(label, maxRetries, run, shouldRetry = () => true) {
  let attempt = 0;
  while (true) {
    try {
      return await run();
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e));
      attempt++;
      if (attempt > maxRetries || !shouldRetry(error)) throw e;
      const delayMs = buildRetryDelayMs(attempt);
      log(
        label + " attempt " + attempt + " failed, retrying in " + delayMs + "ms: " + String(e)
      );
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
var HttpResponseError = class extends Error {
  status;
  constructor(label, status, body) {
    super(label + " failed: " + status + " " + body);
    this.name = "HttpResponseError";
    this.status = status;
  }
};
function shouldRetryHttpError(error) {
  return !(error instanceof HttpResponseError) || error.status >= 500;
}
async function postSignedForm(url, body, label) {
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  if (!res.ok) {
    const text = await res.text();
    throw new HttpResponseError(label, res.status, text);
  }
  return res.text();
}
var renewal = process.env.EVA_VM_RENEWAL;
delete process.env.EVA_VM_RENEWAL;
var accessToken = CONVEX_TOKEN;
var RENEW_AFTER_MS = 12 * 6e4;
var MAX_RENEWAL_BACKOFF_MS = 15e3;
var refreshAt = Date.now() + RENEW_AFTER_MS;
var failedRenewals = 0;
var refreshing;
async function fetchVmToken(ticket) {
  const response = await fetchWithTimeout(CONVEX_URL + "/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: "sandboxJwt:renewVm",
      args: { renewal: ticket },
      format: "json"
    })
  });
  const data = await readResponseJson(response);
  if (!response.ok || !isJsonObject(data) || typeof data.value !== "string") {
    throw new Error("Sandbox session renewal failed");
  }
  return data.value;
}
async function renewVmToken(ticket) {
  try {
    accessToken = await fetchVmToken(ticket);
    failedRenewals = 0;
    refreshAt = Date.now() + RENEW_AFTER_MS;
  } catch (error) {
    const backoffMs = Math.min(
      1e3 * 2 ** failedRenewals,
      MAX_RENEWAL_BACKOFF_MS
    );
    failedRenewals++;
    refreshAt = Date.now() + backoffMs * (0.5 + Math.random() / 2);
    log("vm token renewal failed: " + String(error));
  }
  return accessToken;
}
async function currentVmToken(forceRefreshToken = false) {
  const due = Date.now() >= refreshAt || forceRefreshToken && failedRenewals === 0;
  if (!renewal || !due) return accessToken;
  refreshing ??= renewVmToken(renewal).finally(() => {
    refreshing = void 0;
  });
  return refreshing;
}
async function callConvex(type, path3, args) {
  const endpoint = type === "mutation" ? "/api/mutation" : "/api/action";
  const headers = {
    "Content-Type": "application/json"
  };
  const token = await currentVmToken();
  if (token) headers["Authorization"] = "Bearer " + token;
  const res = await fetchWithTimeout(CONVEX_URL + endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ path: path3, args, format: "json" })
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      "Convex " + type + " " + path3 + " failed: " + res.status + " " + text
    );
  }
  return await readResponseJson(res) ?? null;
}
async function callConvexWithRetry(type, path3, args, maxRetries = CALLBACK_HTTP_MAX_RETRIES) {
  return await withRetries(
    "callConvex(" + type + ")",
    maxRetries,
    () => callConvex(type, path3, args)
  );
}
async function callHarnessSkillCatalogReport(provider, cliVersion, skills) {
  if (!CONVEX_SITE_URL || !HARNESS_CATALOG_TOKEN || !HARNESS_CATALOG_SANDBOX_ID || !REPO_ID) {
    return null;
  }
  const url = CONVEX_SITE_URL + "/api/harness-skills/report";
  const body = new URLSearchParams();
  body.set("provider", provider);
  body.set("cliVersion", cliVersion);
  body.set("skills", JSON.stringify(skills));
  body.set("token", HARNESS_CATALOG_TOKEN);
  body.set("sandboxId", HARNESS_CATALOG_SANDBOX_ID);
  body.set("repoId", REPO_ID);
  return await withRetries(
    "harness skill catalog report",
    CALLBACK_HTTP_MAX_RETRIES,
    () => postSignedForm(url, body, "Harness skill catalog report"),
    shouldRetryHttpError
  );
}
async function reportFirstText(name, value) {
  const identity = getCurrentTurnLease();
  if (!identity || !CONVEX_SITE_URL || !STREAMING_HMAC || !STREAMING_ENTITY_ID) return;
  const body = new URLSearchParams({
    entityId: STREAMING_ENTITY_ID,
    hmac: STREAMING_HMAC,
    touchOnly: "1",
    timing: name,
    elapsed: String(value)
  });
  appendTurnLease(body, identity);
  await postSignedForm(CONVEX_SITE_URL + "/api/streaming/heartbeat", body, "First text timing");
}
async function callStreamingHeartbeatTouchOnce(entityId) {
  const identity = getCurrentTurnLease();
  if (identity === null) return null;
  if (CONVEX_SITE_URL && STREAMING_HMAC) {
    const body = new URLSearchParams();
    body.set("entityId", entityId);
    body.set("hmac", STREAMING_HMAC);
    body.set("touchOnly", "1");
    appendTurnLease(body, identity);
    appendVmMemory(body);
    const response2 = await postSignedForm(
      CONVEX_SITE_URL + "/api/streaming/heartbeat",
      body,
      "Streaming heartbeat touch"
    );
    noteHeartbeatResponse(response2, identity);
    return response2;
  }
  const response = await callConvex("mutation", "turns:heartbeatFromCallback", {
    entityId,
    touchOnly: true,
    turnId: identity.turnId,
    leaseGeneration: identity.leaseGeneration
  });
  noteHeartbeatResponse(response, identity);
  return response;
}
async function callStreamingHeartbeatOnce(entityId, currentActivity, currentContent, pendingQuestion) {
  const identity = getCurrentTurnLease();
  if (identity === null) return null;
  if (CONVEX_SITE_URL && STREAMING_HMAC) {
    const body = new URLSearchParams();
    body.set("entityId", entityId);
    body.set("hmac", STREAMING_HMAC);
    body.set("currentActivity", currentActivity);
    body.set("currentContent", currentContent || "");
    appendTurnLease(body, identity);
    appendVmMemory(body);
    if (pendingQuestion) {
      body.set("pendingQuestion", pendingQuestion);
    }
    const response2 = await postSignedForm(
      CONVEX_SITE_URL + "/api/streaming/heartbeat",
      body,
      "Streaming heartbeat"
    );
    noteHeartbeatResponse(response2, identity);
    return response2;
  }
  const args = {
    entityId,
    touchOnly: false,
    currentActivity,
    currentContent,
    turnId: identity.turnId,
    leaseGeneration: identity.leaseGeneration
  };
  if (pendingQuestion) {
    args.pendingQuestion = pendingQuestion;
  }
  const response = await callConvex(
    "mutation",
    "turns:heartbeatFromCallback",
    args
  );
  noteHeartbeatResponse(response, identity);
  return response;
}
async function callStreamingHeartbeat(entityId, currentActivity, currentContent, pendingQuestion) {
  return await withRetries(
    "streaming heartbeat",
    STREAMING_HEARTBEAT_MAX_RETRIES,
    () => callStreamingHeartbeatOnce(
      entityId,
      currentActivity,
      currentContent,
      pendingQuestion
    )
  );
}
function unwrapConvexMutationPayload(result) {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return null;
  }
  const inner = result.value;
  return typeof inner === "object" && inner !== null && !Array.isArray(inner) ? inner : result;
}
async function callStreamingHeartbeatTouch(entityId) {
  return await withRetries(
    "streaming heartbeat touch",
    STREAMING_HEARTBEAT_MAX_RETRIES,
    () => callStreamingHeartbeatTouchOnce(entityId)
  );
}

// packages/backend/callback-src/parse/stepBudget.ts
var STEP_FIELD_CAPS = {
  command: 600,
  commandDetail: 300,
  output: 1200,
  editSide: 1e3,
  editsMax: 4,
  filesMax: 10,
  contentPreview: 1e3,
  reasoning: 6e3,
  response: 4e3,
  jsonBytes: 600 * 1024
};
function headCap(text, max) {
  if (text.length <= max) {
    return { text, truncated: false };
  }
  return { text: text.slice(0, max), truncated: true };
}
function tailCap(text, max) {
  if (text.length <= max) {
    return { text, truncated: false };
  }
  return { text: text.slice(text.length - max), truncated: true };
}
var HEAVY_FIELDS = ["output", "edits", "files", "contentPreview"];
function stripHeavyField(step, field) {
  if (field === "output" && step.output !== void 0) {
    delete step.output;
    return true;
  }
  if (field === "edits" && step.edits !== void 0) {
    delete step.edits;
    return true;
  }
  if (field === "files" && step.files !== void 0) {
    delete step.files;
    return true;
  }
  if (field === "contentPreview" && step.contentPreview !== void 0) {
    delete step.contentPreview;
    return true;
  }
  return false;
}
function isSubagentText(step) {
  return step.type === "response" && step.parentToolUseId !== void 0;
}
function enforceStepBudget(steps) {
  let encoded = JSON.stringify(steps);
  if (encoded.length <= STEP_FIELD_CAPS.jsonBytes) {
    return steps;
  }
  for (const step of steps) {
    if (encoded.length <= STEP_FIELD_CAPS.jsonBytes) {
      return steps;
    }
    if (isSubagentText(step) && stripHeavyField(step, "output")) {
      encoded = JSON.stringify(steps);
    }
  }
  for (const field of HEAVY_FIELDS) {
    for (const step of steps) {
      if (encoded.length <= STEP_FIELD_CAPS.jsonBytes) {
        return steps;
      }
      if (stripHeavyField(step, field)) {
        encoded = JSON.stringify(steps);
      }
    }
  }
  return steps;
}
function serializeSteps(steps) {
  return JSON.stringify(enforceStepBudget(steps));
}
function serializeFinalSteps(steps, finalText2) {
  const final = finalText2.trim();
  const kept = final ? steps.filter((step) => {
    if (step.type !== "response" || step.parentToolUseId !== void 0) {
      return true;
    }
    const detail = (step.detail ?? "").trim();
    return !final.includes(detail) && !detail.startsWith(final);
  }) : steps;
  return serializeSteps(kept);
}

// packages/backend/callback-src/parse/toolResultCapture.ts
function capCommand(command) {
  return headCap(command, STEP_FIELD_CAPS.command).text;
}
function capContentPreview(content) {
  return headCap(content, STEP_FIELD_CAPS.contentPreview).text;
}
function buildStepOutput(text, exitCode) {
  const trimmed = redactSecrets(text).trim();
  if (!trimmed && exitCode === void 0) {
    return void 0;
  }
  const capped = tailCap(trimmed, STEP_FIELD_CAPS.output);
  return {
    text: capped.text,
    exitCode,
    truncated: capped.truncated ? true : void 0
  };
}
function extractClaudeEdits(input) {
  const edits = [];
  const pushEdit = (oldText, newText) => {
    if (edits.length >= STEP_FIELD_CAPS.editsMax) return;
    edits.push({
      oldText: headCap(oldText, STEP_FIELD_CAPS.editSide).text,
      newText: headCap(newText, STEP_FIELD_CAPS.editSide).text
    });
  };
  if (typeof input.old_string === "string" && typeof input.new_string === "string") {
    pushEdit(input.old_string, input.new_string);
  }
  if (Array.isArray(input.edits)) {
    for (const item of input.edits) {
      if (edits.length >= STEP_FIELD_CAPS.editsMax) break;
      if (!isJsonObject(item)) continue;
      const oldText = typeof item.old_string === "string" ? item.old_string : typeof item.oldText === "string" ? item.oldText : typeof item.old_text === "string" ? item.old_text : "";
      const newText = typeof item.new_string === "string" ? item.new_string : typeof item.newText === "string" ? item.newText : typeof item.new_text === "string" ? item.new_text : "";
      if (oldText || newText) {
        pushEdit(oldText, newText);
      }
    }
  }
  return edits.length > 0 ? edits : void 0;
}
function readNumberField(obj, keys) {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return void 0;
}
function pickToolCallId(obj) {
  const id = readStringField(obj, [
    "call_id",
    "callId",
    "tool_use_id",
    "toolUseId",
    "tool_call_id",
    "toolCallId",
    "id"
  ]);
  return id.trim() ? id.trim() : void 0;
}
function probeToolCompleteResult(source) {
  if (source === null || source === void 0) {
    return void 0;
  }
  if (typeof source === "string") {
    const output2 = buildStepOutput(source);
    return output2 ? { output: output2 } : void 0;
  }
  if (typeof source !== "object" || Array.isArray(source)) {
    return void 0;
  }
  const obj = source;
  const nestedResult = obj.result && typeof obj.result === "object" && !Array.isArray(obj.result) ? obj.result : null;
  const textCandidates = [];
  const pushText = (value) => {
    if (typeof value === "string" && value.trim()) {
      textCandidates.push(value);
    }
  };
  pushText(obj.aggregated_output);
  pushText(obj.aggregatedOutput);
  pushText(obj.output);
  pushText(obj.stdout);
  pushText(obj.stderr);
  pushText(obj.content);
  if (nestedResult) {
    pushText(nestedResult.output);
    pushText(nestedResult.stdout);
    pushText(nestedResult.stderr);
    pushText(nestedResult.content);
  }
  if (typeof obj.result === "string") {
    textCandidates.push(obj.result);
  }
  const exitCode = readNumberField(obj, ["exit_code", "exitCode", "exit"]) ?? (nestedResult ? readNumberField(nestedResult, ["exit_code", "exitCode", "exit"]) : void 0);
  const combined = textCandidates.join("\\n").trim();
  const output = buildStepOutput(combined, exitCode);
  const isError = obj.is_error === true || obj.isError === true || typeof obj.error === "string" && obj.error.trim().length > 0 || exitCode !== void 0 && exitCode !== 0;
  const files = extractFilePaths(obj);
  if (!output && !isError && files.length === 0) {
    return void 0;
  }
  return {
    output,
    isError: isError ? true : void 0,
    files: files.length > 0 ? files : void 0
  };
}
function extractFilePaths(obj) {
  const paths2 = [];
  const seen = /* @__PURE__ */ new Set();
  const add = (path3) => {
    const trimmed = path3.trim();
    if (!trimmed || seen.has(trimmed)) return;
    if (paths2.length >= STEP_FIELD_CAPS.filesMax) return;
    seen.add(trimmed);
    paths2.push(trimmed);
  };
  if (Array.isArray(obj.files)) {
    for (const item of obj.files) {
      if (typeof item === "string") add(item);
    }
  }
  if (Array.isArray(obj.changes)) {
    for (const change of obj.changes) {
      if (!isJsonObject(change)) {
        continue;
      }
      if (typeof change.path === "string") add(change.path);
      if (typeof change.file_path === "string") add(change.file_path);
    }
  }
  return paths2;
}
function probeCodexItemResult(item, failed) {
  const probed = probeToolCompleteResult(item);
  const files = extractFilePaths(item);
  const exitCode = readNumberField(item, ["exit_code", "exitCode"]);
  const isError = failed || exitCode !== void 0 && exitCode !== 0 || probed?.isError === true;
  if (!probed && files.length === 0 && !isError) {
    return void 0;
  }
  return {
    output: probed?.output,
    isError: isError ? true : void 0,
    files: files.length > 0 ? files : probed?.files
  };
}
function probeOpencodeStateResult(state) {
  const status = typeof state.status === "string" ? state.status : "";
  const outputText = typeof state.output === "string" ? state.output : typeof state.error === "string" ? state.error : "";
  const metadata = state.metadata && typeof state.metadata === "object" && !Array.isArray(state.metadata) ? state.metadata : null;
  const exitCode = metadata ? readNumberField(metadata, ["exit", "exit_code", "exitCode"]) : void 0;
  const time = state.time && typeof state.time === "object" && !Array.isArray(state.time) ? state.time : null;
  let durationMs;
  if (time && typeof time.start === "number" && typeof time.end === "number" && time.end >= time.start) {
    durationMs = time.end - time.start;
  }
  const isError = status === "error" || typeof state.error === "string" && state.error.trim().length > 0 || exitCode !== void 0 && exitCode !== 0;
  const output = buildStepOutput(outputText, exitCode);
  if (!output && !isError && durationMs === void 0) {
    return void 0;
  }
  return {
    output,
    isError: isError ? true : void 0,
    durationMs
  };
}

// packages/backend/callback-src/parse/toolSteps.ts
function stringOrUndefined(value) {
  return typeof value === "string" ? value : void 0;
}
function fileStep(type, label, rawPath, extra = {}) {
  return {
    type,
    label,
    detail: rawPath ? shortenPath(rawPath) : void 0,
    path: rawPath || void 0,
    status: "active",
    ...extra
  };
}
function bashStep(command, label = "Running command...", fallbackDetail) {
  return {
    type: "bash",
    label,
    detail: command ? command.slice(0, STEP_FIELD_CAPS.commandDetail) : fallbackDetail,
    command: command ? capCommand(command) : void 0,
    status: "active"
  };
}
function searchStep(kind, detail) {
  return kind === "files" ? { type: "search_files", label: "Searching files...", detail, status: "active" } : { type: "search_code", label: "Searching code...", detail, status: "active" };
}
function webStep(kind, detail) {
  return kind === "fetch" ? { type: "web_fetch", label: "Fetching URL...", detail, status: "active" } : { type: "web_search", label: "Searching web...", detail, status: "active" };
}
function subtaskStep(detail) {
  return { type: "subtask", label: "Running agent...", detail, status: "active" };
}
function toolStep(label, detail) {
  return { type: "tool", label, detail, status: "active" };
}
function tasksStep() {
  return toolStep("Updating tasks...");
}
function opencodeStepFor(tool, input, rawPath) {
  switch (tool) {
    case "read":
      return fileStep("read", "Reading file...", rawPath);
    case "glob":
      return searchStep("files", stringOrUndefined(input.pattern));
    case "grep":
      return searchStep("code", stringOrUndefined(input.pattern));
    case "write": {
      const content = stringOrUndefined(input.content);
      return fileStep("write", "Creating file...", rawPath, {
        contentPreview: content ? capContentPreview(content) : void 0
      });
    }
    case "edit":
      return fileStep("edit", "Editing file...", rawPath, {
        edits: extractClaudeEdits(input)
      });
    case "bash":
      return bashStep(stringOrUndefined(input.command) ?? "");
    case "webfetch":
      return webStep("fetch", stringOrUndefined(input.url));
    case "websearch":
      return webStep("search", stringOrUndefined(input.query));
    case "task":
      return subtaskStep(stringOrUndefined(input.description));
    case "todowrite":
    case "todoread":
      return tasksStep();
    default:
      return toolStep("Using " + tool + "...");
  }
}
function opencodeToolToStep(part) {
  const tool = typeof part.tool === "string" ? part.tool : "tool";
  const input = asJsonObject(asJsonObject(part.state).input);
  const rawPath = stringOrUndefined(input.filePath) ?? stringOrUndefined(input.file_path) ?? stringOrUndefined(input.path) ?? "";
  const toolUseId = pickToolCallId(part) ?? trimmedString(part.callID);
  const step = opencodeStepFor(tool, input, rawPath);
  if (toolUseId) {
    step.toolUseId = toolUseId;
  }
  return step;
}
function getCursorToolFields(args) {
  const rawPath = readStringField(args, [
    "path",
    "file_path",
    "filePath",
    "target_file",
    "targetFile",
    "relativePath",
    "relative_path"
  ]);
  return {
    args,
    rawPath,
    path: rawPath ? shortenPath(rawPath) : "",
    command: readStringField(args, ["command", "cmd"]),
    query: readStringField(args, [
      "query",
      "pattern",
      "url",
      "glob_pattern",
      "globPattern"
    ])
  };
}
function cursorShellStep(fields) {
  return bashStep(fields.command);
}
function cursorEditStep(fields) {
  return fileStep("edit", "Editing file...", fields.rawPath, {
    edits: extractClaudeEdits(fields.args)
  });
}
function cursorDeleteStep(fields) {
  return fileStep("edit", "Deleting file...", fields.rawPath);
}
function cursorMcpStep(fields) {
  const server = readStringField(fields.args, [
    "server",
    "serverName",
    "server_name",
    "toolName",
    "tool_name"
  ]);
  return toolStep(server ? "Using MCP " + server + "..." : "Using MCP tool...");
}
function cursorSearchCodeStep(fields) {
  return searchStep("code", fields.query || fields.path || void 0);
}
var CURSOR_KNOWN_TOOL_STEPS = /* @__PURE__ */ new Map([
  ["read", (f) => fileStep("read", "Reading file...", f.rawPath)],
  [
    "write",
    (f) => {
      const fileText = readStringField(f.args, [
        "fileText",
        "file_text",
        "content",
        "contents"
      ]);
      return fileStep("write", "Creating file...", f.rawPath, {
        contentPreview: fileText ? capContentPreview(fileText) : void 0
      });
    }
  ],
  ["edit", cursorEditStep],
  ["delete", cursorDeleteStep],
  ["glob", (f) => searchStep("files", f.query || f.path || void 0)],
  ["ls", (f) => searchStep("files", f.path || void 0)],
  ["grep", cursorSearchCodeStep],
  ["semSearch", cursorSearchCodeStep],
  ["shell", cursorShellStep],
  [
    "task",
    (f) => subtaskStep(readStringField(f.args, ["description", "prompt"]) || void 0)
  ],
  ["createPlan", tasksStep],
  ["updateTodos", tasksStep],
  ["mcp", cursorMcpStep]
]);
var CURSOR_HEURISTIC_TOOL_STEPS = [
  {
    matches: (tool) => tool.includes("read"),
    toStep: (f) => fileStep("read", "Reading file...", f.rawPath)
  },
  {
    matches: (tool) => tool.includes("write") || tool.includes("create"),
    toStep: (f) => fileStep("write", "Creating file...", f.rawPath)
  },
  {
    matches: (tool) => tool.includes("edit") || tool.includes("patch") || tool.includes("apply") || tool.includes("replace"),
    toStep: cursorEditStep
  },
  {
    matches: (tool) => tool.includes("delete") || tool.includes("remove"),
    toStep: cursorDeleteStep
  },
  {
    matches: (tool) => tool.includes("glob") || tool.includes("list"),
    toStep: (f) => searchStep("files", f.query || f.path || void 0)
  },
  {
    matches: (tool) => tool.includes("websearch") || tool.includes("web_search"),
    toStep: (f) => webStep("search", f.query || void 0)
  },
  {
    matches: (tool) => tool.includes("grep") || tool.includes("search"),
    toStep: (f, tool) => searchStep(
      tool.includes("file") ? "files" : "code",
      f.query || f.path || void 0
    )
  },
  {
    matches: (tool) => tool.includes("bash") || tool.includes("shell") || tool.includes("exec") || tool.includes("command") || tool.includes("terminal"),
    toStep: cursorShellStep
  },
  {
    matches: (tool) => tool.includes("webfetch") || tool.includes("web_fetch") || tool.includes("fetch") && !tool.includes("search"),
    toStep: (f) => webStep("fetch", f.query || void 0)
  },
  {
    matches: (tool) => tool.includes("todo") || tool.includes("plan"),
    toStep: tasksStep
  },
  {
    matches: (tool) => tool.includes("mcp"),
    toStep: cursorMcpStep
  }
];
function cursorSdkToolToStep(name, args) {
  const fields = getCursorToolFields(args);
  const known = CURSOR_KNOWN_TOOL_STEPS.get(name);
  if (known) {
    return known(fields);
  }
  const tool = name.toLowerCase();
  const rule = CURSOR_HEURISTIC_TOOL_STEPS.find((r) => r.matches(tool));
  if (rule) {
    return rule.toStep(fields, tool);
  }
  return toolStep("Using " + (name || "tool") + "...");
}
function toolCallToStep(name, input) {
  const rawPath = stringOrUndefined(input.file_path) ?? "";
  switch (name) {
    case "Read":
      return fileStep("read", "Reading file...", rawPath);
    case "Glob":
      return searchStep("files", stringOrUndefined(input.pattern));
    case "Grep":
      return searchStep("code", stringOrUndefined(input.pattern));
    case "Write": {
      const content = stringOrUndefined(input.content);
      return fileStep("write", "Creating file...", rawPath, {
        contentPreview: content ? capContentPreview(content) : void 0
      });
    }
    case "Edit":
      return fileStep("edit", "Editing file...", rawPath, {
        edits: extractClaudeEdits(input)
      });
    case "Bash":
    case "bash":
      return bashStep(
        stringOrUndefined(input.command) ?? "",
        input.run_in_background === true ? "Running in background..." : "Running command..."
      );
    case "KillShell":
      return bashStep(
        "",
        "Stopping background process...",
        stringOrUndefined(input.shell_id) ?? stringOrUndefined(input.shellId)
      );
    case "Skill":
      return toolStep("Using Skill...", stringOrUndefined(input.skill));
    case "WebFetch":
      return webStep("fetch", stringOrUndefined(input.url));
    case "WebSearch":
      return webStep("search", stringOrUndefined(input.query));
    case "NotebookEdit": {
      const notebookPath = stringOrUndefined(input.notebook_path);
      return {
        type: "notebook",
        label: "Editing notebook...",
        detail: notebookPath !== void 0 ? shortenPath(notebookPath) : void 0,
        path: notebookPath,
        status: "active"
      };
    }
    case "Agent":
    case "Task": {
      const prompt = trimmedString(input.prompt);
      return {
        ...subtaskStep(
          stringOrUndefined(input.description) ?? stringOrUndefined(input.subagent_type)
        ),
        contentPreview: prompt ? capContentPreview(prompt) : void 0
      };
    }
    case "TodoWrite":
      return tasksStep();
    case "TodoRead":
      return toolStep("Reading tasks...");
    case "AskUserQuestion": {
      const questions = parseQuestionInput(input);
      return {
        type: "question",
        label: "Asking a question...",
        detail: questions ? questions[0].question : void 0,
        questions,
        status: "active"
      };
    }
    default:
      return toolStep("Using " + name + "...");
  }
}
function getCodexFieldValue(item, keys) {
  return readStringField(item, keys).trim() || readStringField(asJsonObject(item.input), keys).trim();
}
function getCodexThreadId(event) {
  return trimmedString(event.thread_id) ?? trimmedString(asJsonObject(event.thread).id) ?? "";
}
function getCodexAgentMessageText(item) {
  if (item.type !== "agent_message" && item.type !== "agentMessage") {
    return "";
  }
  if (typeof item.text === "string" && item.text) {
    return item.text;
  }
  if (!Array.isArray(item.content)) {
    return "";
  }
  const parts = [];
  for (const block of item.content) {
    if (!isJsonObject(block)) continue;
    if (typeof block.text === "string" && block.text) {
      parts.push(block.text);
      continue;
    }
    if (typeof block.content === "string" && block.content) {
      parts.push(block.content);
    }
  }
  return parts.join("");
}
function getCodexItemFields(item) {
  const itemType = trimmedString(item.type) ?? "tool";
  const pathValue = getCodexFieldValue(item, [
    "file_path",
    "path",
    "target_file",
    "target_path",
    "notebook_path"
  ]);
  return {
    item,
    itemType,
    pathValue,
    queryValue: getCodexFieldValue(item, ["query", "pattern", "url"]),
    commandValue: getCodexFieldValue(item, ["command", "cmd"]),
    descriptionValue: getCodexFieldValue(item, [
      "description",
      "name",
      "tool",
      "skill"
    ]),
    pathDetail: pathValue ? shortenPath(pathValue) : ""
  };
}
function codexFileChangeStep(fields) {
  const files = extractFilePaths(fields.item);
  return fileStep("edit", "Editing file...", files[0] || fields.pathValue, {
    files: files.length > 0 ? files : void 0
  });
}
function codexMcpToolStep(fields) {
  const { descriptionValue } = fields;
  const normalizedDescription = descriptionValue.toLowerCase();
  if (normalizedDescription.includes("fetch_file")) {
    return {
      type: "read",
      label: "Reading file...",
      detail: descriptionValue || void 0,
      status: "active"
    };
  }
  if (normalizedDescription.includes("search") || normalizedDescription.includes("list_repositories") || normalizedDescription.includes("list_mcp_resources")) {
    return searchStep("code", descriptionValue || void 0);
  }
  return toolStep("Using MCP...", descriptionValue || void 0);
}
var CODEX_ITEM_STEPS = [
  {
    matches: (type) => type.includes("file_change") || type === "filechange",
    toStep: codexFileChangeStep
  },
  {
    matches: (type) => type === "mcp_tool_call" || type === "mcptoolcall",
    toStep: codexMcpToolStep
  },
  {
    matches: (type) => type.includes("web"),
    toStep: (f, type) => webStep(
      type.includes("search") ? "search" : "fetch",
      f.queryValue || f.pathDetail || void 0
    )
  },
  {
    matches: (type) => type.includes("read"),
    toStep: (f) => fileStep("read", "Reading file...", f.pathValue)
  },
  {
    matches: (type) => type.includes("grep") || type.includes("search"),
    toStep: (f, type) => searchStep(
      type.includes("file") ? "files" : "code",
      f.queryValue || f.pathDetail || void 0
    )
  },
  {
    matches: (type) => type.includes("glob") || type.includes("list"),
    toStep: (f) => searchStep("files", f.queryValue || f.pathDetail || void 0)
  },
  {
    matches: (type) => type.includes("write") || type.includes("create"),
    toStep: (f) => fileStep("write", "Creating file...", f.pathValue)
  },
  {
    matches: (type) => type.includes("edit") || type.includes("patch") || type.includes("apply"),
    toStep: (f) => fileStep("edit", "Editing file...", f.pathValue)
  },
  {
    matches: (type) => type.includes("command") || type.includes("shell") || type.includes("bash") || type.includes("exec"),
    toStep: (f) => bashStep(
      f.commandValue,
      "Running command...",
      f.descriptionValue || void 0
    )
  },
  {
    matches: (type) => type.includes("agent") || type === "collabtoolcall",
    toStep: (f) => subtaskStep(f.descriptionValue || void 0)
  }
];
function codexItemToStep(item) {
  const fields = getCodexItemFields(item);
  const normalizedType = fields.itemType.toLowerCase();
  const itemId = trimmedString(item.id);
  const rule = CODEX_ITEM_STEPS.find((r) => r.matches(normalizedType));
  const step = rule ? rule.toStep(fields, normalizedType) : toolStep(
    "Using " + fields.itemType + "...",
    fields.descriptionValue || fields.pathDetail || fields.queryValue || void 0
  );
  if (itemId) step.toolUseId = itemId;
  return step;
}

// packages/backend/callback-src/runtime/sandboxMedia.ts
function mediaCandidateRoots(workDir, rootDirectory) {
  const roots = [workDir];
  const trimmed = rootDirectory?.trim() ?? "";
  if (trimmed.length > 0 && trimmed !== "." && !trimmed.startsWith("/") && !trimmed.includes("..")) {
    const appRoot = \`\${workDir}/\${trimmed.replace(/\\/+\$/, "")}\`;
    if (appRoot !== workDir) {
      roots.push(appRoot);
    }
  }
  return roots;
}
function mediaSearchDirs(workDir, rootDirectory) {
  const roots = mediaCandidateRoots(workDir, rootDirectory);
  return {
    recordings: roots.map((root) => \`\${root}/recordings\`),
    screenshots: roots.map((root) => \`\${root}/screenshots\`)
  };
}

// packages/backend/callback-src/providers/claimPendingTurnParse.ts
function readStopTaskToolUseIds(result) {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) {
    return [];
  }
  const field = payload.stopTaskToolUseIds;
  if (!Array.isArray(field)) {
    return [];
  }
  return field.filter((id) => typeof id === "string");
}
function readCancelRequested(result) {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return false;
  return payload.cancelRequested === true;
}
function readUsageRefreshRequested(result) {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return false;
  return payload.usageRefreshRequested === true;
}
function readTurnLeaseIdentity(result) {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return null;
  const turnId = payload.turnId;
  const leaseGeneration = payload.leaseGeneration;
  if (typeof turnId !== "string" || typeof leaseGeneration !== "number" || !Number.isSafeInteger(leaseGeneration) || leaseGeneration <= 0) {
    return null;
  }
  return { turnId, leaseGeneration };
}

// packages/shared/src/branchPublish.ts
var EVA_BRANCH_PREFIX = "eva/";
function isEvaOwnedBranch(branchName) {
  return branchName.startsWith(EVA_BRANCH_PREFIX);
}
function isChatSideBranch(currentBranch, chatBranch) {
  return isEvaOwnedBranch(chatBranch) && currentBranch.length > chatBranch.length + 1 && currentBranch.startsWith(\`\${chatBranch}-\`);
}
function isDetachedHead(currentBranch) {
  return currentBranch === "" || currentBranch === "HEAD";
}
function planBranchPublish(facts) {
  const { currentBranch, chatBranch } = facts;
  if (currentBranch === chatBranch) {
    return { action: "publish", branch: chatBranch };
  }
  if (isChatSideBranch(currentBranch, chatBranch)) {
    return facts.pinned ? {
      action: "skip",
      reason: \`side branch \${currentBranch} is left unpublished by the branch policy\`
    } : { action: "publish", branch: currentBranch };
  }
  if (isDetachedHead(currentBranch)) {
    if (!facts.chatBranchExists) {
      return {
        action: "refuse",
        reason: \`sandbox is on a detached HEAD and \${chatBranch} does not exist\`
      };
    }
    if (facts.strayCommits > 0) {
      return {
        action: "refuse",
        reason: \`sandbox is on a detached HEAD with \${facts.strayCommits} commit(s) on no branch. Run \\\`git switch -c <name>\\\` to keep them, then \\\`git switch \${chatBranch}\\\`\`
      };
    }
    return { action: "switch-to-chat" };
  }
  if (!facts.chatBranchExists) return { action: "create-chat" };
  return {
    action: "refuse",
    reason: \`sandbox is on \${currentBranch}, not \${chatBranch}. Run \\\`git switch \${chatBranch}\\\`\`
  };
}

// packages/backend/callback-src/runtime/turnCheckpoint.ts
var turnStartSha = "";
var turnStartShas = [];
function readAllRepoShas() {
  const shas = [];
  for (const path3 of REPO_CHECKOUT_DIRS) {
    const sha = readGitHeadSha(path3);
    if (sha === "") continue;
    shas.push({ path: path3, sha });
  }
  return shas;
}
function beginTurnCheckpoint() {
  turnStartSha = readGitHeadSha();
  turnStartShas = readAllRepoShas();
}
function resetTurnCheckpoint() {
  turnStartSha = "";
  turnStartShas = [];
}
function appendTurnCheckpoint(args) {
  if (ENTITY_ID_FIELD !== "chatId") return;
  if (RUN_ID || turnStartSha === "") return;
  if (!isEvaOwnedBranch(readCurrentBranch()) || isReadOnlyCheckout()) return;
  const afterSha = readGitHeadSha();
  if (afterSha === "") return;
  args.beforeSha = turnStartSha;
  args.afterSha = afterSha;
  args.beforeShas = turnStartShas;
  args.afterShas = readAllRepoShas();
}

// packages/backend/callback-src/providers/claimedTurnLifecycle.ts
function readClaimedTurn(result) {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload || typeof payload.prompt !== "string") return null;
  const lifecycle = payload.turnLifecycle;
  if (lifecycle !== "durable") return null;
  const attachmentUrls = Array.isArray(payload.attachmentUrls) ? payload.attachmentUrls.filter(
    (url) => typeof url === "string"
  ) : [];
  const interactionMode = "default";
  const turnLease = readTurnLeaseIdentity(result);
  if (turnLease === null) {
    throw new Error("Durable claimed turn did not include a lease identity");
  }
  return { prompt: payload.prompt, attachmentUrls, interactionMode, turnLease };
}
function startClaimedTurn(turn) {
  if (claimedTurnLifecycleStatus() === "active") {
    throw new Error(
      "Cannot start a claimed turn while another claim is active"
    );
  }
  beginTurnOwnership("claim", turn.turnLease);
  beginTurnCheckpoint();
}
function appendClaimedTurnCompletion(args) {
  const ownership = getTurnOwnership();
  if (ownership.status !== "owned" || ownership.owner !== "claim") {
    throw new Error("Cannot complete a claimed turn before it starts");
  }
  args.turnId = ownership.turnLease.turnId;
  args.leaseGeneration = ownership.turnLease.leaseGeneration;
}
function finishClaimedTurn() {
  endTurnOwnership();
  resetTurnCheckpoint();
}
function claimedTurnLifecycleStatus() {
  const ownership = getTurnOwnership();
  return ownership.status === "owned" && ownership.owner === "claim" ? "active" : "idle";
}
function shouldParkClaimedTurn(input) {
  if (!input.hasActiveRealTurn || input.isCancellationInFlight) return true;
  return input.claimedLeaseTurnId !== null && input.claimedLeaseTurnId !== input.currentLeaseTurnId;
}
function routeClaimedTurn(input) {
  const shouldPark = shouldParkClaimedTurn({
    hasActiveRealTurn: input.hasActiveRealTurn,
    isCancellationInFlight: input.isCancellationInFlight,
    currentLeaseTurnId: getCurrentTurnLease()?.turnId ?? null,
    claimedLeaseTurnId: input.turn.turnLease.turnId
  });
  if (!shouldPark) {
    log(
      \`\${input.logPrefix}: claim discarded while real turn active (prompt lost; pendingTurn was already cleared)\`
    );
    return "discarded";
  }
  if (input.park()) return "parked";
  log(\`\${input.logPrefix}: duplicate claimed turn ignored\`);
  return "duplicate";
}

// packages/backend/callback-src/runtime/daemonProcess.ts
import { readFileSync as readFileSync6, unlinkSync, writeFileSync as writeFileSync8 } from "fs";

// packages/backend/callback-src/providers/githubToken.ts
function tokenFromActionResponse(data) {
  if (!isJsonObject(data)) {
    return null;
  }
  const value = data.value;
  if (!isJsonObject(value)) {
    return null;
  }
  return typeof value.token === "string" ? value.token : null;
}
async function fetchInstallationToken(params) {
  try {
    const response = await fetchWithTimeout(params.convexUrl + "/api/action", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + params.convexToken
      },
      body: JSON.stringify({
        path: "github:getInstallationTokenAction",
        args: { repoId: params.repoId },
        format: "json"
      })
    });
    if (!response.ok) return { token: null };
    const token = tokenFromActionResponse(await readResponseJson(response));
    return token ? { token } : { token: null };
  } catch {
    return { token: null };
  }
}
function applyGithubTokenToEnv(token) {
  process.env.GITHUB_TOKEN = token;
  process.env.GH_TOKEN = token;
}
async function ensureGithubToken(params) {
  const convexUrl = params.convexUrl;
  const convexToken = params.convexToken;
  const repoId = params.repoId;
  if (!convexUrl || !convexToken || !repoId) {
    return { refreshed: false };
  }
  const result = await fetchInstallationToken({
    convexUrl,
    convexToken,
    repoId
  });
  if (result.token === null) return { refreshed: false };
  applyGithubTokenToEnv(result.token);
  return { refreshed: true };
}
async function refreshDaemonGithubTokenFromEnv() {
  return ensureGithubToken({
    convexUrl: CONVEX_URL,
    convexToken: await currentVmToken(),
    repoId: REPO_ID
  });
}

// packages/backend/callback-src/session/claudeSession.ts
import { existsSync as existsSync4, mkdirSync as mkdirSync2, readFileSync as readFileSync4, writeFileSync as writeFileSync3 } from "fs";
function buildClaudeStartupStep() {
  if (callbackState.waitingForFirstAssistantEvent && callbackState.claudeInitAt > 0) {
    const elapsedSeconds = Math.max(
      1,
      Math.floor((Date.now() - callbackState.claudeInitAt) / 1e3)
    );
    return callbackState.activeClaudeSessionMode === "resume" ? {
      label: "Restoring Claude session...",
      detail: "Claude started. Restoring saved context... " + elapsedSeconds + "s"
    } : {
      label: "Starting Claude CLI...",
      detail: "Claude started. Waiting for first output... " + elapsedSeconds + "s"
    };
  }
  return callbackState.activeClaudeSessionMode === "resume" ? {
    label: "Starting Claude CLI...",
    detail: "Launching Claude with saved session..."
  } : {
    label: "Starting Claude CLI...",
    detail: "Launching Claude process..."
  };
}
var CONTEXT_LOST_NOTICE = "Note from Eva: the saved conversation for this chat could not be restored, so this turn starts without it. Earlier messages and instructions are not available to you. Before you act on the message below, read what was said: call eva MCP \`read_chat_log\`, then \`get_agent_state\` with \`transcriptTail\` 50 and no \`id\`. Check git status and git log for the work so far.";
var contextLostReason = null;
function markClaudeContextLost(reason) {
  contextLostReason = reason;
  log("claude context lost: " + reason);
}
function withContextLossNotice(prompt) {
  if (contextLostReason === null) return prompt;
  pushNoticeStep("Earlier context lost", contextLostReason);
  contextLostReason = null;
  return CONTEXT_LOST_NOTICE + "\\n\\n" + prompt;
}
var deliveredSystemPrompt = SYSTEM_PROMPT;
function takeInstructionUpdate() {
  if (!SYSTEM_PROMPT || deliveredSystemPrompt === SYSTEM_PROMPT) return null;
  deliveredSystemPrompt = SYSTEM_PROMPT;
  log("claude instructions changed since this chat's last turn: sent again");
  return \`These are the current Eva instructions for this chat. They replace the Eva instructions in the system prompt, which are out of date:

\${SYSTEM_PROMPT}\`;
}
function readClaudeSessionState() {
  if (!existsSync4(CLAUDE_LOCAL_STATE_FILE)) {
    return null;
  }
  const parsed = tryParseJsonObject(
    readFileSync4(CLAUDE_LOCAL_STATE_FILE, "utf8")
  );
  if (!parsed) return null;
  const resumeSessionId = typeof parsed.resumeSessionId === "string" ? parsed.resumeSessionId.trim() : "";
  if (!isSafeClaudeSessionId(resumeSessionId)) {
    return null;
  }
  return {
    resumeSessionId,
    deliveredSystemPrompt: typeof parsed.deliveredSystemPrompt === "string" ? parsed.deliveredSystemPrompt : null
  };
}
function writeClaudeSessionState() {
  if (!process.env.CLAUDE_SESSION_ID) {
    return;
  }
  const resumeSessionId = typeof callbackState.activeClaudeSessionId === "string" && callbackState.activeClaudeSessionId.trim() ? callbackState.activeClaudeSessionId.trim() : process.env.CLAUDE_SESSION_ID;
  if (!resumeSessionId) {
    return;
  }
  mkdirSync2(CLAUDE_RUNTIME_CONFIG_DIR, { recursive: true });
  writeFileSync3(
    CLAUDE_LOCAL_STATE_FILE,
    JSON.stringify(
      {
        logicalSessionId: process.env.CLAUDE_SESSION_ID,
        resumeSessionId,
        deliveredSystemPrompt,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      },
      null,
      2
    )
  );
}
function collectClaudeTranscriptSessionIds() {
  const sessionIds = /* @__PURE__ */ new Set();
  const configuredSessionId = process.env.CLAUDE_SESSION_ID;
  if (configuredSessionId) {
    sessionIds.add(configuredSessionId);
  }
  const persistedState = readClaudeSessionState();
  if (persistedState && persistedState.resumeSessionId) {
    sessionIds.add(persistedState.resumeSessionId);
  }
  const currentSessionId = typeof callbackState.activeClaudeSessionId === "string" ? callbackState.activeClaudeSessionId.trim() : "";
  if (currentSessionId) {
    sessionIds.add(currentSessionId);
  }
  return Array.from(sessionIds).filter(isSafeClaudeSessionId);
}
function hydratePersistedClaudeState() {
  const startedAt = Date.now();
  if (!process.env.CLAUDE_SESSION_ID) {
    log("hydratePersistedClaudeState skipped: no Claude session id");
    return;
  }
  copyBaseClaudeConfig();
  mkdirSync2(CLAUDE_LOCAL_PROJECT_DIR, { recursive: true });
  const prepareScript = "mkdir -p " + JSON.stringify(CLAUDE_LOCAL_PROJECT_DIR) + " " + JSON.stringify(CLAUDE_RUNTIME_CONFIG_DIR);
  runTimedBashSync(prepareScript, "hydratePersistedClaudeState(prepare)");
  copyFileIfPresent(
    CLAUDE_PERSIST_STATE_FILE,
    CLAUDE_LOCAL_STATE_FILE,
    "hydratePersistedClaudeState(state)"
  );
  const transcriptSessionIds = collectClaudeTranscriptSessionIds();
  for (const sessionId of transcriptSessionIds) {
    copyFileIfPresent(
      buildClaudeTranscriptPath(CLAUDE_PERSIST_PROJECT_DIR, sessionId),
      buildClaudeTranscriptPath(CLAUDE_LOCAL_PROJECT_DIR, sessionId),
      "hydratePersistedClaudeState(" + sessionId + ")"
    );
  }
  log(
    "hydratePersistedClaudeState sessionIds=" + (transcriptSessionIds.length > 0 ? transcriptSessionIds.join(",") : "none")
  );
  log(
    "hydratePersistedClaudeState finished in " + String(Date.now() - startedAt) + "ms"
  );
}
function ensureClaudeWorkspaceTrust() {
  const configPath = CLAUDE_RUNTIME_CONFIG_DIR + "/.claude.json";
  mkdirSync2(CLAUDE_RUNTIME_CONFIG_DIR, { recursive: true });
  const parsed = existsSync4(configPath) ? tryParseJsonObject(readFileSync4(configPath, "utf8")) : null;
  const config = parsed ? { ...parsed } : {};
  const rawProjects = config.projects;
  const projects = rawProjects && typeof rawProjects === "object" && !Array.isArray(rawProjects) ? { ...rawProjects } : {};
  const rawProject = projects[WORK_DIR];
  const projectEntry = rawProject && typeof rawProject === "object" && !Array.isArray(rawProject) ? { ...rawProject } : {};
  projectEntry.hasTrustDialogAccepted = true;
  projects[WORK_DIR] = projectEntry;
  config.projects = projects;
  writeFileSync3(configPath, JSON.stringify(config, null, 2));
}
function resolveClaudeSessionMode() {
  const configuredSessionId = process.env.CLAUDE_SESSION_ID;
  if (!configuredSessionId) {
    return { mode: "none", sessionId: null };
  }
  const persistedState = readClaudeSessionState();
  if (persistedState) {
    if (existsSync4(
      buildClaudeTranscriptPath(
        CLAUDE_LOCAL_PROJECT_DIR,
        persistedState.resumeSessionId
      )
    )) {
      return { mode: "resume", sessionId: persistedState.resumeSessionId };
    }
    markClaudeContextLost(
      "The saved Claude transcript was missing, so a fresh session started."
    );
    return { mode: "session", sessionId: configuredSessionId };
  }
  if (existsSync4(
    buildClaudeTranscriptPath(CLAUDE_LOCAL_PROJECT_DIR, configuredSessionId)
  )) {
    return { mode: "resume", sessionId: configuredSessionId };
  }
  return { mode: "session", sessionId: configuredSessionId };
}
function syncClaudeStateToPersist(reason) {
  if (!process.env.CLAUDE_SESSION_ID) {
    return;
  }
  writeClaudeSessionState();
  const prepareScript = "mkdir -p " + JSON.stringify(CLAUDE_PERSIST_PROJECT_DIR) + " " + JSON.stringify(CLAUDE_PERSIST_DIR);
  runTimedBashSync(
    prepareScript,
    "syncClaudeStateToPersist(" + reason + ":prepare)"
  );
  copyFileIfPresent(
    CLAUDE_LOCAL_STATE_FILE,
    CLAUDE_PERSIST_STATE_FILE,
    "syncClaudeStateToPersist(" + reason + ":state)"
  );
  const transcriptSessionIds = collectClaudeTranscriptSessionIds();
  for (const sessionId of transcriptSessionIds) {
    copyFileIfPresent(
      buildClaudeTranscriptPath(CLAUDE_LOCAL_PROJECT_DIR, sessionId),
      buildClaudeTranscriptPath(CLAUDE_PERSIST_PROJECT_DIR, sessionId),
      "syncClaudeStateToPersist(" + reason + ":" + sessionId + ")"
    );
  }
  log(
    "syncClaudeStateToPersist(" + reason + ") sessionIds=" + (transcriptSessionIds.length > 0 ? transcriptSessionIds.join(",") : "none")
  );
}
function prepareClaudeSessionState() {
  if (!process.env.CLAUDE_SESSION_ID) {
    callbackState.activeClaudeSessionMode = "none";
    updateThinkingStep("Starting Claude CLI...", "Launching Claude process...");
    return { mode: "none", sessionId: null };
  }
  updateThinkingStep(
    "Preparing Claude session...",
    "Hydrating saved session..."
  );
  hydratePersistedClaudeState();
  ensureClaudeWorkspaceTrust();
  const sessionMode = resolveClaudeSessionMode();
  deliveredSystemPrompt = sessionMode.mode === "resume" ? readClaudeSessionState()?.deliveredSystemPrompt ?? null : SYSTEM_PROMPT;
  callbackState.activeClaudeSessionMode = sessionMode.mode;
  updateThinkingStep(
    "Preparing Claude session...",
    sessionMode.mode === "resume" ? "Saved session hydrated. Starting Claude..." : "Preparing fresh saved session..."
  );
  if (sessionMode.sessionId) {
    callbackState.activeClaudeSessionId = sessionMode.sessionId;
  }
  logTranscriptStats(
    sessionMode.sessionId ?? "",
    sessionMode.mode === "resume" ? "resume transcript stats" : "session transcript stats"
  );
  log(
    "prepareClaudeSessionState resolved mode=" + sessionMode.mode + " sessionId=" + (sessionMode.sessionId || "none")
  );
  return sessionMode;
}

// packages/backend/callback-src/runtime/backgroundShells.ts
var PENDING_CAP = 200;
var QUEUE_CAP = 20;
var FLUSH_FAILURE_COOLDOWN_MS = 1e4;
var BG_SHELL_ID_RE = /running in (?:the )?background.*?ID:?\\s*([\\w-]+)/i;
var pendingBashToolUses = /* @__PURE__ */ new Map();
var pendingKillShellUses = /* @__PURE__ */ new Map();
var eventQueue = [];
var drain = { phase: "idle" };
function trimMap(map, cap) {
  while (map.size > cap) {
    const first = map.keys().next();
    if (first.done) break;
    map.delete(first.value);
  }
}
function enqueue(event) {
  if (eventQueue.length >= QUEUE_CAP) {
    eventQueue.shift();
  }
  eventQueue.push(event);
}
function trackClaudeToolUse(name, input, toolUseId) {
  if (!toolUseId) return;
  if (name === "Bash" || name === "bash") {
    const command = typeof input.command === "string" ? input.command : "";
    pendingBashToolUses.set(toolUseId, { command });
    trimMap(pendingBashToolUses, PENDING_CAP);
    return;
  }
  if (name === "KillShell") {
    const shellId = typeof input.shell_id === "string" ? input.shell_id : typeof input.shellId === "string" ? input.shellId : "";
    if (!shellId) return;
    pendingKillShellUses.set(toolUseId, { shellId });
    trimMap(pendingKillShellUses, PENDING_CAP);
  }
}
function trackClaudeToolResult(toolUseId, resultText, isError) {
  if (!toolUseId) return;
  const killPending = pendingKillShellUses.get(toolUseId);
  if (killPending) {
    pendingKillShellUses.delete(toolUseId);
    if (!isError) {
      enqueue({ kind: "agent_killed", shellId: killPending.shellId });
    }
    return;
  }
  const bashPending = pendingBashToolUses.get(toolUseId);
  if (!bashPending) return;
  pendingBashToolUses.delete(toolUseId);
  if (isError) return;
  const match = BG_SHELL_ID_RE.exec(resultText);
  if (!match) return;
  const shellId = match[1];
  enqueue({
    kind: "register",
    key: toolUseId,
    command: bashPending.command,
    ...shellId ? { shellId } : {}
  });
}
function canFlushBackgroundShells() {
  return PROVIDER === "claude" && ENTITY_ID_FIELD === "chatId" && typeof ENTITY_ID === "string" && ENTITY_ID.length > 0;
}
async function flushBackgroundShellQueue() {
  if (!canFlushBackgroundShells()) return;
  if (drain.phase === "sending") return;
  if (drain.phase === "backoff" && Date.now() < drain.until) return;
  const sessionId = ENTITY_ID;
  if (typeof sessionId !== "string" || sessionId.length === 0) return;
  let event = drain.phase === "backoff" ? drain.event : eventQueue.shift();
  while (event) {
    drain = { phase: "sending", event };
    try {
      if (event.kind === "register") {
        const registerArgs = {
          sessionId,
          key: event.key,
          command: event.command
        };
        if (event.shellId !== void 0) {
          registerArgs.shellId = event.shellId;
        }
        await callConvexWithRetry(
          "mutation",
          "backgroundProcesses:register",
          registerArgs
        );
      } else {
        await callConvexWithRetry(
          "mutation",
          "backgroundProcesses:markExitedByShellId",
          { sessionId, shellId: event.shellId }
        );
      }
    } catch (error) {
      drain = { phase: "backoff", event, until: Date.now() + FLUSH_FAILURE_COOLDOWN_MS };
      log(
        "backgroundShells flush failed: " + (error instanceof Error ? error.message : String(error))
      );
      return;
    }
    event = eventQueue.shift();
  }
  drain = { phase: "idle" };
}

// packages/shared/src/contextCompaction.ts
var CONTEXT_COMPACTED_LABEL = "Context compacted";
function shortTokens(count) {
  if (count >= 1e6) return \`\${Number((count / 1e6).toFixed(1))}M\`;
  if (count >= 1e3) return \`\${Number((count / 1e3).toFixed(1))}k\`;
  return String(count);
}
function compactionTokenChange(before, after) {
  return \`\${shortTokens(before)} \\u2192 \${shortTokens(after)}\`;
}

// packages/backend/callback-src/runtime/usageLimits.ts
var REPORT_MUTATION = "usageLimits:report";
var NOTE_REFRESH_MUTATION = "usageLimits:noteRefreshAttempt";
var REPORT_MAX_RETRIES = 1;
var USAGE_LOOKUP_TIMEOUT_MS = 5e3;
var FORCE_USAGE_LOOKUP_TIMEOUT_MS = 2e4;
var USAGE_REPORT_EXIT_GRACE_MS = 7e3;
var USAGE_REPORT_REFRESH_MS = 6 * 60 * 60 * 1e3;
var pendingClaudeUsageReport = null;
var CLAUDE_WINDOW_LABELS = {
  five_hour: "5h",
  seven_day: "Weekly (all models)",
  seven_day_oauth_apps: "Weekly (apps)",
  seven_day_opus: "Weekly (Opus)",
  seven_day_sonnet: "Weekly (Sonnet)",
  seven_day_overage_included: "Weekly (overage included)",
  overage: "Extra usage"
};
function readFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
function readStatus(value) {
  return value === "allowed" || value === "allowed_warning" || value === "rejected" ? value : void 0;
}
function readIsoMs(value) {
  const text = trimmedString(value);
  if (!text) return void 0;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : void 0;
}
function buildWindow(key, label, utilization, resetsAt) {
  return {
    key,
    label,
    ...utilization === void 0 ? {} : { utilization },
    ...resetsAt === void 0 ? {} : { resetsAt }
  };
}
function mergeWindow(snapshot, window2) {
  const windows = snapshot.windows ?? [];
  const index = windows.findIndex((existing) => existing.key === window2.key);
  if (index >= 0) {
    windows[index] = window2;
  } else {
    windows.push(window2);
  }
  snapshot.windows = windows;
}
function ensureSnapshot() {
  const existing = callbackState.usageLimitSnapshot;
  if (existing) return existing;
  const created = { completeness: "partial" };
  callbackState.usageLimitSnapshot = created;
  return created;
}
function normalizeWindowKey(key) {
  if (key === "seven_day_oi") return "model_scoped:Fable";
  return key;
}
function labelForWindowKey(key) {
  if (CLAUDE_WINDOW_LABELS[key]) return CLAUDE_WINDOW_LABELS[key];
  if (key.startsWith("model_scoped:")) {
    return \`Weekly (\${key.slice("model_scoped:".length)})\`;
  }
  return key;
}
function mergeClaudeRateLimitEvent(event) {
  const info = event.rate_limit_info;
  if (!isJsonObject(info)) return;
  const status = readStatus(info.status);
  const rawKey = trimmedString(info.rateLimitType);
  if (!status && !rawKey) return;
  const snapshot = ensureSnapshot();
  snapshot.completeness = "partial";
  if (status) snapshot.status = status;
  if (!rawKey) return;
  const key = normalizeWindowKey(rawKey);
  const resetsAtSeconds = readFiniteNumber(info.resetsAt);
  mergeWindow(
    snapshot,
    buildWindow(
      key,
      labelForWindowKey(key),
      readFiniteNumber(info.utilization),
      resetsAtSeconds === void 0 ? void 0 : Math.round(resetsAtSeconds * 1e3)
    )
  );
}
function pushUsageWindow(windows, key, entry, label) {
  if (!entry) return;
  const utilization = readFiniteNumber(entry.utilization);
  const resetsAt = readIsoMs(entry.resets_at);
  if (utilization === void 0 && resetsAt === void 0) return;
  windows.push(
    buildWindow(
      key,
      label ?? CLAUDE_WINDOW_LABELS[key] ?? key,
      utilization,
      resetsAt
    )
  );
}
function readClaudeUsageWindows(response) {
  const limits = response?.rate_limits;
  if (!limits) return [];
  const windows = [];
  pushUsageWindow(windows, "five_hour", limits.five_hour);
  pushUsageWindow(windows, "seven_day", limits.seven_day);
  pushUsageWindow(windows, "seven_day_opus", limits.seven_day_opus);
  pushUsageWindow(windows, "seven_day_sonnet", limits.seven_day_sonnet);
  pushUsageWindow(windows, "seven_day_oauth_apps", limits.seven_day_oauth_apps);
  pushUsageWindow(
    windows,
    "seven_day_overage_included",
    limits.seven_day_overage_included
  );
  for (const entry of limits.model_scoped ?? []) {
    const name = trimmedString(entry.display_name);
    if (!name) continue;
    pushUsageWindow(windows, "model_scoped:" + name, entry, \`Weekly (\${name})\`);
  }
  pushUsageWindow(windows, "overage", limits.overage);
  return windows;
}
function unwrapUsagePayload(response) {
  const nested = response.value;
  if (nested !== null && nested !== void 0 && (nested.rate_limits_available !== void 0 || nested.rate_limits !== void 0 || nested.subscription_type !== void 0)) {
    return nested;
  }
  return response;
}
function usageAvailability(payload) {
  if (payload.rate_limits_available === true) return true;
  if (payload.rate_limits_available === false) return false;
  if (payload.rate_limits !== void 0 && payload.rate_limits !== null) {
    return true;
  }
  return null;
}
function noteDaemonRefresh(captured, available, detail) {
  void callConvexWithRetry(
    "mutation",
    NOTE_REFRESH_MUTATION,
    {
      captured,
      detail,
      ...available === null ? {} : { available }
    },
    REPORT_MAX_RETRIES
  ).catch(() => {
  });
}
async function captureClaudeUsage(readUsage, recordAttempt = false) {
  let timer;
  const lookupTimeoutMs = recordAttempt ? FORCE_USAGE_LOOKUP_TIMEOUT_MS : USAGE_LOOKUP_TIMEOUT_MS;
  try {
    const response = await Promise.race([
      readUsage(),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve("timeout"), lookupTimeoutMs);
      })
    ]);
    if (response === "timeout") {
      log("usage limits: claude usage lookup timed out");
      if (recordAttempt) noteDaemonRefresh(false, null, "timeout");
      return false;
    }
    if (!response) {
      if (recordAttempt) noteDaemonRefresh(false, null, "null-response");
      return false;
    }
    const payload = unwrapUsagePayload(response);
    const available = usageAvailability(payload);
    if (available === null) {
      log("usage limits: claude usage response omitted availability");
      if (recordAttempt) noteDaemonRefresh(false, null, "omitted-availability");
      return false;
    }
    if (available === false) {
      log(
        "usage limits: claude plan usage unavailable \\u2014 preserving prior reading"
      );
      if (!callbackState.usageLimitSnapshot) {
        callbackState.usageLimitSnapshot = { completeness: "refused" };
      }
      if (recordAttempt) {
        noteDaemonRefresh(false, false, "rate-limits-unavailable");
      }
      return false;
    }
    const snapshot = { completeness: "complete" };
    const subscriptionType = trimmedString(payload.subscription_type);
    if (subscriptionType) snapshot.subscriptionType = subscriptionType;
    snapshot.windows = readClaudeUsageWindows(payload);
    callbackState.usageLimitSnapshot = snapshot;
    if (recordAttempt) {
      noteDaemonRefresh(true, true, subscriptionType ?? "complete");
    }
    return true;
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    log("usage limits: claude usage lookup failed \\u2014 " + messageText);
    if (recordAttempt) {
      noteDaemonRefresh(false, null, "error:" + messageText.slice(0, 120));
    }
    return false;
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
}
function captureClaudeUsageLimitError(error) {
  if (!error) return;
  if (!isUsageLimitError(error)) return;
  const snapshot = ensureSnapshot();
  snapshot.status = "rejected";
}
function windowToJson(window2) {
  return {
    key: window2.key,
    label: window2.label,
    ...window2.utilization === void 0 ? {} : { utilization: window2.utilization },
    ...window2.resetsAt === void 0 ? {} : { resetsAt: window2.resetsAt }
  };
}
function buildUsageLimitReportArgs(repoId, provider, providerAccountId, snapshot) {
  return {
    repoId,
    provider,
    completeness: snapshot.completeness,
    ...providerAccountId ? { providerAccountId } : {},
    ...snapshot.subscriptionType === void 0 ? {} : { subscriptionType: snapshot.subscriptionType },
    ...snapshot.status === void 0 ? {} : { status: snapshot.status },
    ...snapshot.windows === void 0 ? {} : { windows: snapshot.windows.map(windowToJson) }
  };
}
async function reportUsageLimits(provider, force = false) {
  const snapshot = callbackState.usageLimitSnapshot;
  if (!snapshot) return;
  if (!REPO_ID) {
    log("usage limits: no REPO_ID in the environment \\u2014 not reporting");
    return;
  }
  const args = buildUsageLimitReportArgs(
    REPO_ID,
    provider,
    PROVIDER_ACCOUNT_ID,
    snapshot
  );
  const fingerprint = JSON.stringify(args);
  const capturedAt = Date.now();
  if (!force && fingerprint === callbackState.lastReportedUsageLimits && capturedAt - callbackState.lastReportedUsageLimitsAt < USAGE_REPORT_REFRESH_MS) {
    return;
  }
  callbackState.lastReportedUsageLimits = fingerprint;
  try {
    await callConvexWithRetry(
      "mutation",
      REPORT_MUTATION,
      { ...args, capturedAt },
      REPORT_MAX_RETRIES
    );
    callbackState.lastReportedUsageLimitsAt = capturedAt;
  } catch (error) {
    callbackState.lastReportedUsageLimits = "";
    callbackState.lastReportedUsageLimitsAt = 0;
    const messageText = error instanceof Error ? error.message : String(error);
    log("usage limits: report failed \\u2014 " + messageText);
  }
}
async function captureAndReportClaudeUsage(input) {
  const captured = await captureClaudeUsage(
    input.readUsage,
    input.force === true
  );
  captureClaudeUsageLimitError(input.error);
  if (input.force === true && !captured) return;
  await reportUsageLimits("claude", input.force === true);
}
function startClaudeUsageReport(input) {
  const report = captureAndReportClaudeUsage(input);
  pendingClaudeUsageReport = report;
  void report.finally(() => {
    if (pendingClaudeUsageReport === report) pendingClaudeUsageReport = null;
  });
}
async function waitForPendingClaudeUsageReport() {
  const pending = pendingClaudeUsageReport;
  if (!pending) return;
  let timer;
  await Promise.race([
    pending,
    new Promise((resolve) => {
      timer = setTimeout(resolve, USAGE_REPORT_EXIT_GRACE_MS);
    })
  ]);
  if (timer !== void 0) clearTimeout(timer);
}

// packages/backend/callback-src/parse/sdkTaxonomy.ts
var loggedUnknownKinds = /* @__PURE__ */ new Set();
var knownBackgroundTaskIds = /* @__PURE__ */ new Set();
function readCompactionChange(metadata) {
  if (!isJsonObject(metadata)) return void 0;
  const { pre_tokens: before, post_tokens: after } = metadata;
  if (typeof before !== "number" || typeof after !== "number") return void 0;
  return compactionTokenChange(before, after);
}
function readStringArray(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    const s = trimmedString(item);
    if (s) out.push(s);
  }
  return out;
}
function pushNoticeStep2(label, detail) {
  return [
    {
      kind: "push_step",
      step: {
        type: "notice",
        label,
        detail,
        status: "complete"
      }
    }
  ];
}
function completeActiveStatusStep() {
  for (let i = callbackState.accumulatedSteps.length - 1; i >= 0; i--) {
    const step = callbackState.accumulatedSteps[i];
    if (step.type === "status" && step.status === "active") {
      step.status = "complete";
      return;
    }
  }
}
function patchStepDetailByToolUseId(toolUseId, detail) {
  for (let i = callbackState.accumulatedSteps.length - 1; i >= 0; i--) {
    const step = callbackState.accumulatedSteps[i];
    if (step.toolUseId === toolUseId && step.status === "active") {
      step.detail = detail;
      return;
    }
  }
  const last = callbackState.accumulatedSteps[callbackState.accumulatedSteps.length - 1];
  if (last?.status === "active") {
    last.detail = detail;
  }
}
function patchStepsWithSummary(toolUseIds, summary) {
  const idSet = new Set(toolUseIds);
  for (const step of callbackState.accumulatedSteps) {
    if (step.toolUseId && idSet.has(step.toolUseId)) {
      step.detail = summary;
    }
  }
}
function appendHookDetail(hookId, detail) {
  for (let i = callbackState.accumulatedSteps.length - 1; i >= 0; i--) {
    const step = callbackState.accumulatedSteps[i];
    if (step.type === "hook" && step.toolUseId === hookId) {
      const trimmed = detail.trim();
      if (!trimmed) return;
      step.detail = step.detail ? \`\${step.detail}
\${trimmed}\` : trimmed;
      return;
    }
  }
}
function readFileNamesFromPersisted(event) {
  const filesField = event.files;
  if (!Array.isArray(filesField)) return "";
  const names = [];
  for (const entry of filesField) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const filename = trimmedString(entry.filename);
    if (filename) names.push(filename);
  }
  return names.join(", ");
}
function readBackgroundTaskIds(event) {
  const tasksField = event.tasks;
  if (!Array.isArray(tasksField)) return [];
  const ids = [];
  for (const task of tasksField) {
    if (!isJsonObject(task)) {
      continue;
    }
    const taskId = trimmedString(task.task_id);
    if (taskId) ids.push(taskId);
  }
  return ids;
}
function readBackgroundTaskDescriptions(event) {
  const tasksField = event.tasks;
  const descriptions = /* @__PURE__ */ new Map();
  if (!Array.isArray(tasksField)) return descriptions;
  for (const task of tasksField) {
    if (!isJsonObject(task)) {
      continue;
    }
    const taskId = trimmedString(task.task_id);
    const description = trimmedString(task.description);
    if (taskId && description) {
      descriptions.set(taskId, description);
    }
  }
  return descriptions;
}
function diffNewBackgroundTaskIds(taskIds) {
  const newly = [];
  for (const id of taskIds) {
    if (!knownBackgroundTaskIds.has(id)) {
      newly.push(id);
    }
  }
  for (const id of taskIds) {
    knownBackgroundTaskIds.add(id);
  }
  return newly;
}
function logUnknownSdkKind(kind) {
  if (loggedUnknownKinds.has(kind)) return;
  loggedUnknownKinds.add(kind);
  log("unhandled sdk kind: " + kind);
}
function parseModelReroute(event) {
  const subtype = trimmedString(event.subtype);
  if (subtype === "model_reroute" || subtype === "model_fallback") {
    const reason = trimmedString(event.reason) ?? trimmedString(event.message) ?? trimmedString(event.content);
    return pushNoticeStep2("Model rerouted", reason);
  }
  if (subtype === "model_refusal_fallback") {
    return pushNoticeStep2(
      "Request declined, model changed",
      trimmedString(event.content)
    );
  }
  if (subtype === "model_refusal_no_fallback") {
    return pushNoticeStep2("Request declined", trimmedString(event.content));
  }
  if (subtype === "informational") {
    const content = trimmedString(event.content);
    if (content && (content.toLowerCase().includes("rerouted") || content.toLowerCase().includes("fallback model"))) {
      return pushNoticeStep2("Model rerouted", content);
    }
  }
  return null;
}
function isTaskSystemSubtype(subtype) {
  return subtype === "task_started" || subtype === "task_updated" || subtype === "task_notification" || subtype === "task_progress";
}
function consumesClaudeSdkTaxonomyMessage(event) {
  const messageType = typeof event.type === "string" ? event.type.trim() : void 0;
  if (!messageType) return false;
  if (messageType === "tool_progress" || messageType === "tool_use_summary" || messageType === "auth_status" || messageType === "rate_limit_event") {
    return true;
  }
  if (messageType !== "system") return false;
  const subtype = typeof event.subtype === "string" ? event.subtype.trim() : void 0;
  if (!subtype || subtype === "init" || isTaskSystemSubtype(subtype)) {
    return false;
  }
  return true;
}
function parseClaudeSdkTaxonomy(event) {
  const messageType = trimmedString(event.type);
  if (!messageType) return [];
  if (messageType !== "system" && messageType !== "tool_progress" && messageType !== "tool_use_summary" && messageType !== "auth_status" && messageType !== "rate_limit_event") {
    return [];
  }
  if (messageType === "rate_limit_event") {
    mergeClaudeRateLimitEvent(event);
    return [];
  }
  if (messageType === "auth_status") {
    return [];
  }
  if (messageType === "tool_progress") {
    completeActiveStatusStep();
    const toolUseId = trimmedString(event.tool_use_id);
    const elapsed = event.elapsed_time_seconds;
    if (toolUseId && typeof elapsed === "number" && Number.isFinite(elapsed)) {
      const seconds = Math.max(0, Math.floor(elapsed));
      patchStepDetailByToolUseId(toolUseId, \`\${seconds}s elapsed\`);
    }
    return [];
  }
  if (messageType === "tool_use_summary") {
    completeActiveStatusStep();
    const summary = trimmedString(event.summary);
    const ids = readStringArray(event.preceding_tool_use_ids);
    if (summary && ids.length > 0) {
      patchStepsWithSummary(ids, summary);
    }
    return [];
  }
  const subtype = trimmedString(event.subtype);
  if (!subtype) {
    logUnknownSdkKind(\`\${messageType}:?\`);
    return [];
  }
  if (subtype === "thinking_tokens") {
    return [];
  }
  if (subtype === "status") {
    if (event.status === "compacting") {
      return [
        { kind: "mark_last_complete" },
        {
          kind: "push_step",
          step: {
            type: "status",
            label: "Compacting context...",
            status: "active"
          }
        }
      ];
    }
    return [];
  }
  completeActiveStatusStep();
  if (subtype === "compact_boundary") {
    return pushNoticeStep2(CONTEXT_COMPACTED_LABEL, readCompactionChange(event.compact_metadata));
  }
  if (subtype === "files_persisted") {
    const names = readFileNamesFromPersisted(event);
    return pushNoticeStep2(
      "Files persisted",
      names.length > 0 ? names : void 0
    );
  }
  if (subtype === "hook_started") {
    const hookId = trimmedString(event.hook_id);
    const hookName = trimmedString(event.hook_name) ?? "Hook";
    if (!hookId) return [];
    return [
      { kind: "mark_last_complete" },
      {
        kind: "push_step",
        step: {
          type: "hook",
          label: hookName,
          toolUseId: hookId,
          status: "active"
        },
        trackingId: hookId
      }
    ];
  }
  if (subtype === "hook_progress") {
    const hookId = trimmedString(event.hook_id);
    const output = trimmedString(event.output) ?? trimmedString(event.stdout) ?? trimmedString(event.stderr);
    if (hookId && output) {
      appendHookDetail(hookId, output);
    }
    return [];
  }
  if (subtype === "hook_response") {
    const hookId = trimmedString(event.hook_id);
    if (!hookId) return [];
    return [{ kind: "complete_tool", trackingId: hookId }];
  }
  if (subtype === "background_tasks_changed") {
    const taskIds = readBackgroundTaskIds(event);
    const descriptions = readBackgroundTaskDescriptions(event);
    const newly = diffNewBackgroundTaskIds(taskIds);
    const events = [];
    for (const taskId of newly) {
      const description = descriptions.get(taskId);
      events.push(
        ...pushNoticeStep2("Agent moved to background", description ?? taskId)
      );
    }
    return events;
  }
  const reroute = parseModelReroute(event);
  if (reroute) {
    return reroute;
  }
  if (subtype !== "init" && subtype !== "task_started" && subtype !== "task_updated" && subtype !== "task_notification" && subtype !== "task_progress") {
    logUnknownSdkKind(\`\${messageType}:\${subtype}\`);
  }
  return [];
}
function completeStatusOnNonStatusMessage(event) {
  const messageType = trimmedString(event.type);
  if (messageType === "system" && event.subtype === "status") {
    return;
  }
  completeActiveStatusStep();
}

// packages/backend/callback-src/providers/claude.ts
function claudeToolCompleteResult(resultText, isError, toolUseId) {
  let answers;
  if (toolUseId !== void 0) {
    const stored = callbackState.questionAnswers.get(toolUseId);
    if (stored) {
      answers = stored;
      callbackState.questionAnswers.delete(toolUseId);
    }
  }
  const output = buildStepOutput(resultText);
  if (!output && !isError && !answers) {
    return void 0;
  }
  return {
    output,
    isError: isError ? true : void 0,
    answers
  };
}
function extractToolResultText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const item of content) {
    if (typeof item === "string") {
      parts.push(item);
      continue;
    }
    if (isJsonObject(item) && item.type === "text" && typeof item.text === "string") {
      parts.push(item.text);
    }
  }
  return parts.join("");
}
function normalizeTodoStatus(value) {
  return value === "in_progress" || value === "completed" ? value : "pending";
}
function reduceTodoState(name, input) {
  if (name === "TodoWrite") {
    const raw = Array.isArray(input.todos) ? input.todos : [];
    callbackState.todoState.length = 0;
    for (const item of raw) {
      if (!isJsonObject(item)) continue;
      const content = typeof item.content === "string" ? item.content : "";
      if (!content) continue;
      callbackState.todoState.push({ content, status: normalizeTodoStatus(item.status) });
    }
  } else if (name === "TaskCreate") {
    const content = typeof input.subject === "string" ? input.subject : typeof input.description === "string" ? input.description : "";
    if (content) {
      callbackState.todoState.push({ content, status: normalizeTodoStatus(input.status) });
    }
  } else if (name === "TaskUpdate") {
    const last = callbackState.todoState[callbackState.todoState.length - 1];
    if (last) {
      if (input.status !== void 0)
        last.status = normalizeTodoStatus(input.status);
      if (typeof input.subject === "string" && input.subject) {
        last.content = input.subject;
      }
    }
  }
  return callbackState.todoState.map((t) => ({ ...t }));
}
function parseClaudeStreamEvent(event) {
  const events = [];
  const inner = isJsonObject(event.event) ? event.event : null;
  if (!inner) return events;
  if (inner.type === "message_start") {
    events.push({ kind: "mark_message_start" });
    return events;
  }
  if (inner.type === "content_block_start") {
    const contentBlock = isJsonObject(inner.content_block) ? inner.content_block : null;
    if (contentBlock && contentBlock.type === "text") {
      events.push({ kind: "mark_text_block_start" });
    }
    return events;
  }
  if (inner.type !== "content_block_delta") return events;
  const delta = isJsonObject(inner.delta) ? inner.delta : null;
  if (!delta) return events;
  if (delta.type === "text_delta" && typeof delta.text === "string") {
    if (delta.text) {
      events.push({ kind: "stream_text_delta", text: delta.text });
    }
    return events;
  }
  if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
    if (delta.thinking) {
      events.push({ kind: "update_reasoning", text: delta.thinking });
    }
  }
  return events;
}
function messageContentBlocks(event) {
  const content = asJsonObject(event.message).content;
  if (!Array.isArray(content)) return [];
  return content.filter(isJsonObject);
}
function claudeToolResultEvent(toolUseId, content, isError) {
  const resultText = content !== void 0 ? extractToolResultText(content) : "";
  if (toolUseId) {
    trackClaudeToolResult(toolUseId, resultText, isError);
  }
  const result = claudeToolCompleteResult(resultText, isError, toolUseId);
  return result ? { kind: "complete_tool", trackingId: toolUseId, result } : { kind: "complete_tool", trackingId: toolUseId };
}
function parseClaudeUserEvent(event) {
  const events = [];
  for (const block of messageContentBlocks(event)) {
    const toolUseId = trimmedString(block.tool_use_id);
    if (block.type === "tool_result" && toolUseId) {
      events.push(
        claudeToolResultEvent(
          toolUseId,
          block.content,
          block.is_error === true
        )
      );
    }
  }
  return events;
}
var TODO_TOOL_NAMES = /* @__PURE__ */ new Set(["TodoWrite", "TaskCreate", "TaskUpdate"]);
var SILENT_TOOL_NAMES = /* @__PURE__ */ new Set([
  "TodoRead",
  "TaskGet",
  "TaskList",
  "ExitPlanMode"
]);
function pushClaudeToolUseEvents(events, block, name, parentToolUseId) {
  const input = asJsonObject(block.input);
  if (TODO_TOOL_NAMES.has(name)) {
    events.push({ kind: "set_todos", todos: reduceTodoState(name, input) });
    return;
  }
  if (SILENT_TOOL_NAMES.has(name)) return;
  const step = toolCallToStep(name, input);
  const trackingId = trimmedString(block.id);
  if (trackingId) {
    step.toolUseId = trackingId;
    trackClaudeToolUse(name, input, trackingId);
  }
  if (parentToolUseId) step.parentToolUseId = parentToolUseId;
  events.push(
    trackingId ? { kind: "push_step", step, trackingId } : { kind: "push_step", step }
  );
  if (!BLOCKING_QUESTIONS_ENABLED && name === "AskUserQuestion" && block.input) {
    events.push({
      kind: "set_pending_question",
      data: JSON.stringify(block.input)
    });
  }
}
function pushClaudeSubagentTextEvent(events, block, parentToolUseId) {
  if (block.type !== "text" || !("text" in block) || !block.text) return;
  const output = buildStepOutput(String(block.text));
  if (!output) return;
  events.push({
    kind: "push_subagent_text",
    step: {
      type: "response",
      label: "Agent message",
      status: "complete",
      parentToolUseId,
      output
    }
  });
}
function pushClaudeAssistantBlockEvents(events, block, parentToolUseId) {
  if (block.type === "tool_use" && typeof block.name === "string") {
    pushClaudeToolUseEvents(events, block, block.name, parentToolUseId);
  } else if (parentToolUseId) {
    pushClaudeSubagentTextEvent(events, block, parentToolUseId);
  } else if (block.type === "thinking" && "thinking" in block && block.thinking) {
    events.push({ kind: "update_reasoning", text: String(block.thinking) });
  } else if (block.type === "text" && "text" in block && block.text) {
    if (!callbackState.streamedAssistantTextThisMessage) {
      events.push({ kind: "append_text", text: String(block.text) });
    }
  }
}
function parseClaudeAssistantEvent(event) {
  const events = [];
  if (callbackState.waitingForFirstAssistantEvent) {
    events.push({ kind: "mark_first_assistant" });
  }
  const blocks = messageContentBlocks(event);
  const parentToolUseId = trimmedString(event.parent_tool_use_id);
  for (const block of blocks) {
    pushClaudeAssistantBlockEvents(events, block, parentToolUseId);
  }
  return events;
}
function claudeParseLine(event) {
  if (consumesClaudeSdkTaxonomyMessage(event)) {
    return parseClaudeSdkTaxonomy(event);
  }
  if (event.type === "stream_event") {
    if (trimmedString(event.parent_tool_use_id)) return [];
    return parseClaudeStreamEvent(event);
  }
  if (event.type === "tool_result") {
    return [
      claudeToolResultEvent(
        trimmedString(event.tool_use_id),
        event.content,
        event.is_error === true
      )
    ];
  }
  if (event.type === "user") return parseClaudeUserEvent(event);
  if (event.type !== "assistant") return [];
  return parseClaudeAssistantEvent(event);
}
function onStreamLine(parsed) {
  if (parsed.type === "system" && parsed.subtype === "init" && typeof parsed.session_id === "string" && parsed.session_id.trim()) {
    callbackState.activeClaudeSessionId = parsed.session_id.trim();
    callbackState.claudeInitAt = Date.now();
    callbackState.waitingForFirstAssistantEvent = true;
    log(
      "claude init event after " + String(elapsedAttemptMs()) + "ms sessionId=" + callbackState.activeClaudeSessionId
    );
    log("captured Claude session id " + callbackState.activeClaudeSessionId);
    const startupStep = buildClaudeStartupStep();
    updateThinkingStep(startupStep.label, startupStep.detail);
    return { needsHeartbeat: true };
  }
  if (parsed.type === "assistant") {
    if (callbackState.firstAssistantEventAt === 0) {
      callbackState.firstAssistantEventAt = Date.now();
      log(
        "first assistant event after " + String(callbackState.firstAssistantEventAt - callbackState.activeAttemptStartedAt) + "ms"
      );
    }
    const message = isJsonObject(parsed.message) ? parsed.message : null;
    const contentBlocks = message && Array.isArray(message.content) ? message.content : [];
    for (const block of contentBlocks) {
      if (isJsonObject(block) && block.type === "text" && typeof block.text === "string") {
        if (callbackState.firstTextBlockAt === 0) {
          callbackState.firstTextBlockAt = Date.now();
          log(
            "first text block after " + String(callbackState.firstTextBlockAt - callbackState.activeAttemptStartedAt) + "ms chars=" + String(block.text.length)
          );
        }
        break;
      }
    }
    return {};
  }
  if (parsed.type === "result" && !callbackState.resultEventSeen) {
    callbackState.resultEventSeen = true;
    syncClaudeStateToPersist("result-event");
  }
  return {};
}
var claudeAdapter = {
  parseLine: claudeParseLine,
  onStreamLine(_line, parsed) {
    return onStreamLine(parsed);
  }
};

// packages/backend/callback-src/session/codexSession.ts
import { mkdirSync as mkdirSync4, writeFileSync as writeFileSync5 } from "fs";

// packages/backend/callback-src/session/createSessionStore.ts
import { existsSync as existsSync5, mkdirSync as mkdirSync3, readFileSync as readFileSync5, writeFileSync as writeFileSync4 } from "fs";
function createSessionStore(config) {
  const readSessionState = () => {
    const statePath = existsSync5(config.localStateFile) ? config.localStateFile : existsSync5(config.persistStateFile) ? config.persistStateFile : "";
    if (!statePath) {
      return null;
    }
    try {
      const parsed = JSON.parse(readFileSync5(statePath, "utf8"));
      if (!isJsonObject(parsed)) {
        return null;
      }
      const value = parsed[config.resumeField];
      if (typeof value === "string" && value.trim()) {
        if (config.resumeField === "resumeThreadId") {
          return { resumeThreadId: value.trim() };
        }
        return { resumeSessionId: value.trim() };
      }
    } catch (error) {
      console.error(
        "Failed to read session state from " + statePath + ":",
        String(error)
      );
    }
    return null;
  };
  const writeSessionState = () => {
    const activeId = config.getActiveId();
    if (!activeId) {
      return;
    }
    mkdirSync3(config.runtimeHomeDir, { recursive: true });
    const payload = {
      [config.resumeField]: activeId,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    writeFileSync4(config.localStateFile, JSON.stringify(payload, null, 2));
  };
  const hydratePersistedState = (label) => {
    mkdirSync3(config.runtimeHomeDir, { recursive: true });
    copyFileIfPresent(
      config.persistStateFile,
      config.localStateFile,
      label + "(state)"
    );
  };
  const syncStateToPersist = (label) => {
    writeSessionState();
    mkdirSync3(config.persistDir, { recursive: true });
    copyFileIfPresent(
      config.localStateFile,
      config.persistStateFile,
      label + "(state)"
    );
  };
  return {
    readSessionState,
    writeSessionState,
    hydratePersistedState,
    syncStateToPersist
  };
}

// packages/backend/callback-src/session/codexSession.ts
var store = createSessionStore({
  runtimeHomeDir: CODEX_RUNTIME_HOME_DIR,
  persistDir: CODEX_PERSIST_DIR,
  localStateFile: CODEX_LOCAL_STATE_FILE,
  persistStateFile: CODEX_PERSIST_STATE_FILE,
  resumeField: "resumeThreadId",
  getActiveId: () => callbackState.activeCodexThreadId
});
var readCodexSessionState = store.readSessionState;
var writeCodexSessionState = store.writeSessionState;
function syncCodexStateToPersist() {
  store.syncStateToPersist("syncCodexStateToPersist");
  copyFileIfPresent(
    CODEX_AUTH_FILE,
    CODEX_PERSIST_AUTH_FILE,
    "syncCodexStateToPersist(auth)"
  );
}
function writeCodexFileIfConfigured(fileName, rawValue, encodedValue) {
  const value = rawValue || (encodedValue ? decodeBase64(encodedValue) : "");
  if (!value) {
    return;
  }
  mkdirSync4(CODEX_RUNTIME_HOME_DIR, { recursive: true });
  writeFileSync5(CODEX_RUNTIME_HOME_DIR + "/" + fileName, value);
}
function tomlInlineTable(record) {
  const entries = Object.entries(record).map(([key, value]) => \`\${JSON.stringify(key)} = \${JSON.stringify(value)}\`).join(", ");
  return \`{ \${entries} }\`;
}
function codexMcpServerSections(servers) {
  return Object.entries(servers).flatMap(([name, server]) => {
    const header = ["", \`[mcp_servers.\${JSON.stringify(name)}]\`];
    if (server.type === "stdio") {
      return [
        ...header,
        \`command = \${JSON.stringify(server.command)}\`,
        \`args = [\${server.args.map((arg) => JSON.stringify(arg)).join(", ")}]\`,
        \`env = \${tomlInlineTable(server.env)}\`
      ];
    }
    return [
      ...header,
      \`url = \${JSON.stringify(server.url)}\`,
      \`http_headers = \${tomlInlineTable(server.headers)}\`
    ];
  });
}
function buildCodexRuntimeConfig(rawValue, encodedValue, fastMode = codexFastMode, mcpServers = evaMcpServers) {
  const configuredValue = rawValue || (encodedValue ? decodeBase64(encodedValue) : "");
  const preservedLines = configuredValue ? configuredValue.split(/\\r?\\n/).filter((line) => {
    const trimmed = line.trim().toLowerCase();
    return !trimmed.startsWith("sandbox_mode") && !trimmed.startsWith("approval_policy") && !trimmed.startsWith("service_tier") && !(codexReasoningEffort && trimmed.startsWith("model_reasoning_effort"));
  }) : [];
  const normalizedPreservedLines = preservedLines.filter((line) => line.trim());
  const runtimeLines = [
    'approval_policy = "never"',
    'sandbox_mode = "danger-full-access"'
  ];
  if (codexReasoningEffort) {
    runtimeLines.push(\`model_reasoning_effort = "\${codexReasoningEffort}"\`);
  }
  if (fastMode) {
    runtimeLines.push('service_tier = "fast"');
  }
  if (normalizedPreservedLines.length > 0) {
    runtimeLines.push(...normalizedPreservedLines);
  }
  runtimeLines.push(...codexMcpServerSections(mcpServers));
  return runtimeLines.join("\\n") + "\\n";
}
function hydratePersistedCodexState() {
  store.hydratePersistedState("hydratePersistedCodexState");
  if (!CODEX_AUTH_JSON && !CODEX_AUTH_JSON_BASE64) {
    copyFileIfPresent(
      CODEX_PERSIST_AUTH_FILE,
      CODEX_AUTH_FILE,
      "hydratePersistedCodexState(auth)"
    );
  }
  writeCodexFileIfConfigured(
    "auth.json",
    CODEX_AUTH_JSON,
    CODEX_AUTH_JSON_BASE64
  );
  mkdirSync4(CODEX_RUNTIME_HOME_DIR, { recursive: true });
  writeFileSync5(
    CODEX_RUNTIME_HOME_DIR + "/config.toml",
    buildCodexRuntimeConfig(CODEX_CONFIG_TOML, CODEX_CONFIG_TOML_BASE64)
  );
}
function prepareCodexSessionState() {
  updateThinkingStep(
    "Preparing Codex session...",
    "Hydrating saved session..."
  );
  hydratePersistedCodexState();
  const persistedState = readCodexSessionState();
  updateThinkingStep(
    "Preparing Codex session...",
    persistedState ? "Saved session hydrated. Starting Codex..." : "Preparing fresh Codex session..."
  );
  return persistedState && persistedState.resumeThreadId ? { mode: "resume", sessionId: persistedState.resumeThreadId } : { mode: "none", sessionId: null };
}

// packages/backend/callback-src/providers/codex.ts
var isCodexAgentMessageType = (type) => type === "agent_message" || type === "agentMessage";
function nonEmptyDelta(event) {
  return typeof event.delta === "string" && event.delta ? event.delta : void 0;
}
function codexStepEvent(item) {
  const step = codexItemToStep(item);
  const trackingId = step.type !== "thinking" && typeof item.id === "string" ? item.id : void 0;
  return trackingId ? { kind: "push_step", step, trackingId } : { kind: "push_step", step };
}
function codexToolCompleteEvent(item, failed) {
  const result = probeCodexItemResult(item, failed);
  if (typeof item.id === "string") {
    return result ? { kind: "complete_tool", trackingId: item.id, result } : { kind: "complete_tool", trackingId: item.id };
  }
  if (result) return { kind: "complete_tool", result };
  return { kind: "mark_last_complete" };
}
function codexItemEvents(type, item) {
  const isAgentMessage = isCodexAgentMessageType(item.type);
  if (type === "item.started" && isAgentMessage) {
    return [{ kind: "mark_message_start" }];
  }
  if (item.type === "reasoning" && type !== "item.failed") {
    return typeof item.text === "string" && item.text.trim() ? [{ kind: "update_reasoning", text: item.text }] : [];
  }
  const isToolItem = typeof item.type === "string" && !isAgentMessage;
  if (type === "item.started" && isToolItem) {
    return [codexStepEvent(item)];
  }
  if (type === "item.completed" && isAgentMessage) {
    const messageText = getCodexAgentMessageText(item);
    return messageText && !callbackState.streamedAssistantTextThisMessage ? [{ kind: "append_text", text: messageText }] : [];
  }
  if (type !== "item.updated" && isToolItem) {
    return [codexToolCompleteEvent(item, type === "item.failed")];
  }
  return [];
}
var CODEX_ITEM_EVENT_TYPES = /* @__PURE__ */ new Set([
  "item.started",
  "item.updated",
  "item.completed",
  "item.failed"
]);
function codexParseLine(event) {
  const threadId = getCodexThreadId(event);
  if (event.type === "thread.started" && threadId) {
    return [
      { kind: "set_codex_thread", threadId },
      {
        kind: "update_thinking",
        label: "Starting Codex SDK...",
        detail: "Restoring saved context..."
      }
    ];
  }
  if (event.type === "turn.started") {
    return [
      {
        kind: "update_thinking",
        label: "Starting Codex SDK...",
        detail: "Codex is reasoning..."
      }
    ];
  }
  const delta = nonEmptyDelta(event);
  if (event.type === "item.agent_message.delta" && delta) {
    return [{ kind: "stream_text_delta", text: delta }];
  }
  if (event.type === "item.reasoning.delta" && delta) {
    return [{ kind: "update_reasoning", text: delta }];
  }
  const item = event.item;
  if (typeof event.type === "string" && CODEX_ITEM_EVENT_TYPES.has(event.type) && isJsonObject(item)) {
    return codexItemEvents(event.type, item);
  }
  if (event.type === "turn.completed") {
    return [{ kind: "mark_last_complete" }];
  }
  return [];
}
function onStreamLine2(parsed) {
  const threadId = getCodexThreadId(parsed);
  if (parsed.type === "thread.started" && threadId) {
    callbackState.activeCodexThreadId = threadId;
    writeCodexSessionState();
    return {};
  }
  if (parsed.type === "turn.completed" && !callbackState.resultEventSeen) {
    callbackState.resultEventSeen = true;
    syncCodexStateToPersist();
  }
  return {};
}
var codexAdapter = {
  parseLine: codexParseLine,
  onStreamLine(_line, parsed) {
    return onStreamLine2(parsed);
  }
};

// packages/backend/callback-src/session/cursorSession.ts
var store2 = createSessionStore({
  runtimeHomeDir: CURSOR_RUNTIME_HOME_DIR,
  persistDir: CURSOR_PERSIST_DIR,
  localStateFile: CURSOR_LOCAL_STATE_FILE,
  persistStateFile: CURSOR_PERSIST_STATE_FILE,
  resumeField: "resumeSessionId",
  getActiveId: () => callbackState.activeCursorSessionId
});
var readCursorSessionState = store2.readSessionState;
var writeCursorSessionState = store2.writeSessionState;
function syncCursorStateToPersist() {
  store2.syncStateToPersist("syncCursorStateToPersist");
}
function hydratePersistedCursorState() {
  store2.hydratePersistedState("hydratePersistedCursorState");
}
function prepareCursorSessionState() {
  updateThinkingStep(
    "Preparing Cursor session...",
    "Hydrating saved session..."
  );
  hydratePersistedCursorState();
  const persistedState = readCursorSessionState();
  updateThinkingStep(
    "Preparing Cursor session...",
    persistedState ? "Saved session hydrated. Starting Cursor..." : "Preparing fresh Cursor session..."
  );
  if (persistedState && persistedState.resumeSessionId) {
    callbackState.activeCursorSessionId = persistedState.resumeSessionId;
    return { mode: "resume", sessionId: persistedState.resumeSessionId };
  }
  return { mode: "none", sessionId: null };
}

// packages/backend/callback-src/providers/cursor.ts
function probeCursorSdkToolResult(status, result) {
  const eventIsError = status === "error";
  if (result === void 0 || result === null) {
    return eventIsError ? { isError: true } : void 0;
  }
  let payload = result;
  let envelopeIsError = false;
  if (typeof result === "object" && !Array.isArray(result)) {
    const envStatus = typeof result.status === "string" ? result.status : "";
    if (envStatus === "success" && result.value !== void 0) {
      payload = result.value;
    } else if (envStatus === "error" && result.error !== void 0) {
      payload = result.error;
      envelopeIsError = true;
    }
  }
  const isError = eventIsError || envelopeIsError;
  if (typeof payload === "string") {
    const output = buildStepOutput(payload);
    if (!output && !isError) return void 0;
    return { output, isError: isError ? true : void 0 };
  }
  if (isError && payload && typeof payload === "object" && !Array.isArray(payload) && typeof payload.message === "string" && payload.message.trim()) {
    return {
      output: buildStepOutput(payload.message),
      isError: true
    };
  }
  const probed = probeToolCompleteResult(payload) ?? {};
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    if (!probed.output && typeof payload.diffString === "string" && payload.diffString.trim()) {
      probed.output = buildStepOutput(payload.diffString);
    }
    if (typeof payload.executionTime === "number" && Number.isFinite(payload.executionTime)) {
      probed.durationMs = payload.executionTime;
    }
  }
  if (isError) probed.isError = true;
  if (!probed.output && probed.isError === void 0 && !probed.files && probed.durationMs === void 0) {
    return void 0;
  }
  return probed;
}
function cursorToolCallEvents(event) {
  const callId = typeof event.call_id === "string" && event.call_id.trim() ? event.call_id.trim() : void 0;
  const status = typeof event.status === "string" ? event.status : "";
  const name = typeof event.name === "string" ? event.name : "";
  const args = event.args && typeof event.args === "object" && !Array.isArray(event.args) ? event.args : {};
  if (status === "running") {
    if (callId && (callbackState.cursorKnownToolIds.has(callId) || callbackState.cursorTerminalToolIds.has(callId))) {
      return [];
    }
    const step = cursorSdkToolToStep(name, args);
    if (callId) {
      step.toolUseId = callId;
      callbackState.cursorKnownToolIds.add(callId);
      return [{ kind: "push_step", step, trackingId: callId }];
    }
    return [{ kind: "push_step", step }];
  }
  if (status === "completed" || status === "error") {
    const events = [];
    if (callId) {
      if (callbackState.cursorTerminalToolIds.has(callId)) return [];
      if (!callbackState.cursorKnownToolIds.has(callId)) {
        const step = cursorSdkToolToStep(name, args);
        step.toolUseId = callId;
        callbackState.cursorKnownToolIds.add(callId);
        events.push({ kind: "push_step", step, trackingId: callId });
      }
      callbackState.cursorTerminalToolIds.add(callId);
    }
    const result = probeCursorSdkToolResult(status, event.result);
    events.push(
      result ? { kind: "complete_tool", trackingId: callId, result } : { kind: "complete_tool", trackingId: callId }
    );
    return events;
  }
  return [];
}
function cursorCompactionEventPhase(type) {
  if (type === "summary-started" || type === "summary_started") {
    return "started";
  }
  if (type === "summary-completed" || type === "summary_completed") {
    return "completed";
  }
  return null;
}
var SILENT_EVENT_TYPES = /* @__PURE__ */ new Set([
  "user",
  "status",
  "request",
  "task",
  "usage"
]);
var reportedSilentTypes = /* @__PURE__ */ new Set();
function cursorParseLine(event) {
  const events = cursorEventToCanonical(event);
  if (events.length === 0) {
    const type = typeof event.type === "string" ? event.type : "(untyped)";
    if (!SILENT_EVENT_TYPES.has(type) && !reportedSilentTypes.has(type)) {
      reportedSilentTypes.add(type);
      log(
        "cursor stream event '" + type + "' produced no activity steps; parser and SDK may disagree on its shape"
      );
    }
  }
  return events;
}
function cursorEventToCanonical(event) {
  const events = [];
  if (event.type === "system") {
    events.push({
      kind: "update_thinking",
      label: "Cursor agent ready",
      detail: "Model context initialized."
    });
    return events;
  }
  if (event.type === "assistant") {
    const message = event.message && typeof event.message === "object" && !Array.isArray(event.message) ? event.message : null;
    const contentBlocks = message && Array.isArray(message.content) ? message.content : [];
    for (const block of contentBlocks) {
      if (block && typeof block === "object" && !Array.isArray(block) && block.type === "text" && typeof block.text === "string" && block.text) {
        events.push({ kind: "stream_text_delta", text: block.text });
      }
    }
    return events;
  }
  if (event.type === "thinking" && typeof event.text === "string" && event.text) {
    events.push({ kind: "update_reasoning", text: event.text });
    return events;
  }
  if (event.type === "tool_call") {
    return cursorToolCallEvents(event);
  }
  if (event.type === "result") {
    events.push({ kind: "mark_last_complete" });
    return events;
  }
  if (typeof event.type === "string") {
    const compactionPhase = cursorCompactionEventPhase(event.type);
    if (compactionPhase === "started") {
      events.push({
        kind: "update_thinking",
        label: "Compacting context...",
        detail: "Cursor is summarizing the conversation in place."
      });
      return events;
    }
    if (compactionPhase === "completed") {
      events.push({
        kind: "update_thinking",
        label: "Context compacted",
        detail: "The agent continues with its history summarized in place."
      });
      return events;
    }
  }
  return events;
}
function onStreamLine3(parsed) {
  if (parsed.type === "system" && typeof parsed.agent_id === "string" && parsed.agent_id.trim()) {
    const agentId = parsed.agent_id.trim();
    if (agentId !== callbackState.activeCursorSessionId) {
      callbackState.activeCursorSessionId = agentId;
      writeCursorSessionState();
      return { needsHeartbeat: true };
    }
    return {};
  }
  if (parsed.type === "assistant") {
    if (callbackState.firstAssistantEventAt === 0) callbackState.firstAssistantEventAt = Date.now();
    const message = parsed.message && typeof parsed.message === "object" && !Array.isArray(parsed.message) ? parsed.message : null;
    const contentBlocks = message && Array.isArray(message.content) ? message.content : [];
    for (const block of contentBlocks) {
      if (block && typeof block === "object" && !Array.isArray(block) && block.type === "text" && typeof block.text === "string" && callbackState.firstTextBlockAt === 0) {
        callbackState.firstTextBlockAt = Date.now();
        break;
      }
    }
    return {};
  }
  if (parsed.type === "tool_call") {
    callbackState.firstTextBlockAt = 0;
    return {};
  }
  if (parsed.type === "result" && !callbackState.resultEventSeen) {
    callbackState.resultEventSeen = true;
    syncCursorStateToPersist();
  }
  return {};
}
var cursorAdapter = {
  parseLine: cursorParseLine,
  onStreamLine(_line, parsed) {
    return onStreamLine3(parsed);
  }
};

// packages/backend/callback-src/session/opencodeSession.ts
import { mkdirSync as mkdirSync5, writeFileSync as writeFileSync6 } from "fs";
var store3 = createSessionStore({
  runtimeHomeDir: OPENCODE_RUNTIME_HOME_DIR,
  persistDir: OPENCODE_PERSIST_DIR,
  localStateFile: OPENCODE_LOCAL_STATE_FILE,
  persistStateFile: OPENCODE_PERSIST_STATE_FILE,
  resumeField: "resumeSessionId",
  getActiveId: () => callbackState.activeOpencodeSessionId
});
var readOpencodeSessionState = store3.readSessionState;
var writeOpencodeSessionState = store3.writeSessionState;
function syncOpencodeStateToPersist() {
  store3.syncStateToPersist("syncOpencodeStateToPersist");
  copyFileIfPresent(
    OPENCODE_AUTH_FILE,
    OPENCODE_PERSIST_AUTH_FILE,
    "syncOpencodeStateToPersist(auth)"
  );
}
var OPENCODE_PERMISSION_ALLOW_ALL = '{"*":"allow"}';
function hydratePersistedOpencodeState() {
  store3.hydratePersistedState("hydratePersistedOpencodeState");
  const configJson = OPENCODE_CONFIG_JSON || (OPENCODE_CONFIG_JSON_BASE64 ? decodeBase64(OPENCODE_CONFIG_JSON_BASE64) : "");
  if (configJson) {
    process.env.OPENCODE_CONFIG_CONTENT = configJson;
  }
  mkdirSync5(OPENCODE_AUTH_DIR, { recursive: true });
  const authJson = OPENCODE_AUTH_JSON || (OPENCODE_AUTH_JSON_BASE64 ? decodeBase64(OPENCODE_AUTH_JSON_BASE64) : "");
  if (authJson) {
    writeFileSync6(OPENCODE_AUTH_FILE, authJson);
  } else {
    copyFileIfPresent(
      OPENCODE_PERSIST_AUTH_FILE,
      OPENCODE_AUTH_FILE,
      "hydratePersistedOpencodeState(auth)"
    );
  }
  process.env.OPENCODE_PERMISSION = OPENCODE_PERMISSION_ALLOW_ALL;
  process.env.OPENCODE_DISABLE_AUTOUPDATE = "1";
}
function prepareOpencodeSessionState() {
  updateThinkingStep(
    "Preparing Opencode session...",
    "Hydrating saved session..."
  );
  hydratePersistedOpencodeState();
  const persistedState = readOpencodeSessionState();
  updateThinkingStep(
    "Preparing Opencode session...",
    persistedState ? "Saved session hydrated. Starting Opencode..." : "Preparing fresh Opencode session..."
  );
  if (persistedState && persistedState.resumeSessionId) {
    callbackState.activeOpencodeSessionId = persistedState.resumeSessionId;
    return { mode: "resume", sessionId: persistedState.resumeSessionId };
  }
  return { mode: "none", sessionId: null };
}

// packages/backend/callback-src/providers/opencode.ts
function opencodeParseLine(event) {
  const events = [];
  if (event.type === "reasoning" && event.part && typeof event.part === "object" && !Array.isArray(event.part) && typeof event.part.text === "string" && event.part.text) {
    events.push({ kind: "update_reasoning", text: event.part.text });
    return events;
  }
  if (event.type === "text" && event.part && typeof event.part === "object" && !Array.isArray(event.part) && typeof event.part.text === "string" && event.part.text) {
    events.push({ kind: "append_text", text: event.part.text });
    return events;
  }
  if (event.type === "tool_use" && event.part && typeof event.part === "object" && !Array.isArray(event.part)) {
    const state = "state" in event.part && event.part.state && typeof event.part.state === "object" && !Array.isArray(event.part.state) ? event.part.state : {};
    const status = typeof state.status === "string" ? state.status : "";
    if (status === "running") {
      const step = opencodeToolToStep(event.part);
      const trackingId = step.toolUseId;
      events.push(
        trackingId ? { kind: "push_step", step, trackingId } : { kind: "push_step", step }
      );
      return events;
    }
    if (status === "completed" || status === "error") {
      const step = opencodeToolToStep(event.part);
      const result = probeOpencodeStateResult(state);
      events.push(
        result ? {
          kind: "complete_tool",
          trackingId: step.toolUseId,
          result
        } : { kind: "complete_tool", trackingId: step.toolUseId }
      );
      return events;
    }
    return events;
  }
  if (event.type === "step_finish") {
    const reason = event.part && typeof event.part === "object" && !Array.isArray(event.part) && typeof event.part.reason === "string" ? event.part.reason : "";
    if (reason === "stop") {
      events.push({ kind: "mark_last_complete" });
    }
    return events;
  }
  return events;
}
function onStreamLine4(parsed) {
  const sessionID = typeof parsed.sessionID === "string" && parsed.sessionID.trim() ? parsed.sessionID.trim() : "";
  let needsHeartbeat = false;
  if (sessionID && sessionID !== callbackState.activeOpencodeSessionId) {
    callbackState.activeOpencodeSessionId = sessionID;
    writeOpencodeSessionState();
    needsHeartbeat = true;
  }
  if (parsed.type === "step_start") {
    if (callbackState.firstAssistantEventAt === 0) {
      callbackState.firstAssistantEventAt = Date.now();
    }
  }
  if (parsed.type === "text" && parsed.part && typeof parsed.part === "object" && !Array.isArray(parsed.part) && typeof parsed.part.text === "string" && parsed.part.text) {
    if (callbackState.firstTextBlockAt === 0) {
      callbackState.firstTextBlockAt = Date.now();
    }
  }
  if (parsed.type === "step_finish" && parsed.part && typeof parsed.part === "object" && !Array.isArray(parsed.part) && parsed.part.reason === "stop" && !callbackState.resultEventSeen) {
    if (typeof parsed.part.messageID === "string" && parsed.part.messageID) {
      callbackState.opencodeFinalMessageId = parsed.part.messageID;
    }
    callbackState.resultEventSeen = true;
    syncOpencodeStateToPersist();
  }
  return needsHeartbeat ? { needsHeartbeat: true } : {};
}
var opencodeAdapter = {
  parseLine: opencodeParseLine,
  onStreamLine(_line, parsed) {
    return onStreamLine4(parsed);
  }
};

// packages/backend/callback-src/parse/canonical.ts
var stepStartedAt = /* @__PURE__ */ new WeakMap();
function mergeToolResult(step, result) {
  if (result.output) {
    step.output = result.output;
  }
  if (result.isError !== void 0) {
    step.isError = result.isError;
  }
  if (result.files && result.files.length > 0) {
    step.files = result.files;
  }
  if (result.durationMs !== void 0) {
    step.durationMs = result.durationMs;
  }
  if (result.answers) {
    step.answers = result.answers;
  }
}
function markStepComplete(step) {
  if (!callbackState.sentToolDuration && shouldRecordProgressStep(step)) {
    const started2 = stepStartedAt.get(step);
    if (started2 !== void 0) {
      callbackState.sentToolDuration = true;
      if (Math.random() < 0.1) callbackState.pendingTiming ??= { name: "toolDuration", value: Date.now() - started2 };
    }
  }
  step.status = "complete";
  if (completedLabels[step.label]) {
    step.label = completedLabels[step.label];
  } else if (step.label.startsWith("Using ") && step.label.endsWith("...")) {
    step.label = "Used " + step.label.slice(6, -3);
  }
  if (step.durationMs === void 0) {
    const started2 = stepStartedAt.get(step);
    if (started2 !== void 0) {
      step.durationMs = Date.now() - started2;
    }
  }
}
function markLastComplete() {
  if (callbackState.accumulatedSteps.length === 0) return;
  markStepComplete(callbackState.accumulatedSteps[callbackState.accumulatedSteps.length - 1]);
}
function completeTool(trackingId, result) {
  const wasInFlight = trackingId === void 0 || callbackState.inFlightToolIds.delete(trackingId);
  if (wasInFlight && callbackState.inFlightToolUses > 0) callbackState.inFlightToolUses--;
  if (trackingId) {
    for (let i = callbackState.accumulatedSteps.length - 1; i >= 0; i--) {
      const step = callbackState.accumulatedSteps[i];
      if (step.toolUseId === trackingId) {
        if (result) mergeToolResult(step, result);
        markStepComplete(step);
        return;
      }
    }
  }
  if (!wasInFlight) return;
  for (let i = callbackState.accumulatedSteps.length - 1; i >= 0; i--) {
    const step = callbackState.accumulatedSteps[i];
    if (step.type === "response") continue;
    if (result) mergeToolResult(step, result);
    markStepComplete(step);
    return;
  }
}
function summarizeTodos(todos) {
  const done = todos.filter((t) => t.status === "completed").length;
  return \`\${done} of \${todos.length} done\`;
}
function applyTodosSnapshot(todos) {
  const existing = callbackState.accumulatedSteps.find((step) => step.type === "todos");
  if (existing) {
    existing.todos = todos;
    existing.detail = summarizeTodos(todos);
    return;
  }
  markLastComplete();
  callbackState.accumulatedSteps.push({
    type: "todos",
    label: "Updating tasks...",
    detail: summarizeTodos(todos),
    todos,
    status: "active"
  });
  callbackState.lastStepType = "tool";
}
function appendReasoningDetail(step, next) {
  const current = step.detail ?? "";
  const merged = next.startsWith(current) ? next : current + next;
  step.detail = headCap(merged, STEP_FIELD_CAPS.reasoning).text;
}
function applyReasoningSnapshot(text) {
  const next = String(text);
  if (!next) return;
  const last = callbackState.accumulatedSteps[callbackState.accumulatedSteps.length - 1];
  if (last && last.type === "reasoning" && last.status === "active") {
    appendReasoningDetail(last, next);
    callbackState.lastStepType = "thinking";
    return;
  }
  markLastComplete();
  const step = {
    type: "reasoning",
    label: "Thinking...",
    status: "active",
    detail: headCap(next, STEP_FIELD_CAPS.reasoning).text
  };
  callbackState.accumulatedSteps.push(step);
  stepStartedAt.set(step, Date.now());
  callbackState.lastStepType = "thinking";
}
function appendResponseText(added) {
  if (!added) return;
  const last = callbackState.accumulatedSteps[callbackState.accumulatedSteps.length - 1];
  if (last && last.type === "response" && last.status === "active") {
    last.detail = headCap(
      (last.detail ?? "") + added,
      STEP_FIELD_CAPS.response
    ).text;
    return;
  }
  const text = added.trimStart();
  if (!text) return;
  markLastComplete();
  const step = {
    type: "response",
    label: "Response",
    status: "active",
    detail: headCap(text, STEP_FIELD_CAPS.response).text
  };
  callbackState.accumulatedSteps.push(step);
  stepStartedAt.set(step, Date.now());
}
function pushNoticeStep(label, detail) {
  pushProgressStep({ type: "notice", label, detail, status: "complete" });
}
function pushSteerStep(text) {
  pushProgressStep({
    type: "steer",
    label: "Steered",
    detail: text,
    status: "complete"
  });
}
function updateThinkingStep(label, detail) {
  callbackState.transientThinkingStep = {
    type: "thinking",
    label,
    detail,
    status: "active"
  };
  callbackState.lastStepType = "thinking";
}
function clearThinkingStep() {
  callbackState.transientThinkingStep = null;
}
function shouldRecordProgressStep(step) {
  return step.type !== "thinking" && step.type !== "reasoning" && step.type !== "response";
}
function pushProgressStep(step) {
  if (!shouldRecordProgressStep(step)) {
    updateThinkingStep(step.label, step.detail);
    return;
  }
  const last = callbackState.accumulatedSteps[callbackState.accumulatedSteps.length - 1];
  const isFirstChildUnderParent = step.parentToolUseId !== void 0 && last !== void 0 && last.toolUseId === step.parentToolUseId;
  if (!isFirstChildUnderParent) {
    markLastComplete();
  }
  callbackState.accumulatedSteps.push(step);
  stepStartedAt.set(step, Date.now());
  callbackState.lastStepType = "tool";
}
function parseToCanonical(event, provider = PROVIDER) {
  if (provider === "cursor") return cursorParseLine(event);
  if (provider === "opencode") return opencodeParseLine(event);
  if (provider === "codex") return codexParseLine(event);
  return claudeParseLine(event);
}
function applyCanonicalEvents(events) {
  if (events.length === 0) return false;
  for (const ev of events) {
    if (!callbackState.firstRuntimeText && (ev.kind === "stream_text_delta" || ev.kind === "append_text") && ev.text && callbackState.activeAttemptStartedAt > 0) {
      const name = ev.kind === "stream_text_delta" ? "agentFirstDelta" : "agentFirstBlock";
      const value = Date.now() - callbackState.activeAttemptStartedAt;
      callbackState.firstRuntimeText = { name, value };
      if (Math.random() < 0.1) void reportFirstText(name, value).catch(() => {
      });
    }
    if (ev.kind === "stream_text_delta" && ev.text && callbackState.deltaAt >= 0) {
      if (callbackState.deltaAt === 0) callbackState.deltaAt = Date.now();
      else {
        const gap = Date.now() - callbackState.deltaAt;
        callbackState.deltaAt = -1;
        if (Math.random() < 0.1) callbackState.pendingTiming ??= { name: "agentDeltaGap", value: gap };
      }
    }
    switch (ev.kind) {
      case "update_thinking":
        updateThinkingStep(ev.label, ev.detail);
        break;
      case "push_step":
        clearThinkingStep();
        pushProgressStep(ev.step);
        if (shouldRecordProgressStep(ev.step)) {
          if (ev.trackingId) callbackState.inFlightToolIds.add(ev.trackingId);
          callbackState.inFlightToolUses++;
        }
        break;
      case "complete_tool":
        clearThinkingStep();
        completeTool(ev.trackingId, ev.result);
        break;
      case "mark_last_complete":
        clearThinkingStep();
        markLastComplete();
        break;
      case "append_text":
        clearThinkingStep();
        appendStreamedContent(ev.text, true);
        break;
      case "push_subagent_text":
        clearThinkingStep();
        callbackState.accumulatedSteps.push(ev.step);
        break;
      case "stream_text_delta":
        clearThinkingStep();
        appendStreamedContent(ev.text, callbackState.pendingParagraphBreak);
        callbackState.pendingParagraphBreak = false;
        callbackState.streamedAssistantTextThisMessage = true;
        break;
      case "mark_message_start":
        callbackState.streamedAssistantTextThisMessage = false;
        callbackState.pendingParagraphBreak = true;
        break;
      case "mark_text_block_start":
        callbackState.pendingParagraphBreak = true;
        break;
      case "update_reasoning":
        clearThinkingStep();
        applyReasoningSnapshot(ev.text);
        break;
      case "set_pending_question":
        clearThinkingStep();
        callbackState.pendingQuestionData = ev.data;
        break;
      case "set_todos":
        clearThinkingStep();
        applyTodosSnapshot(ev.todos);
        break;
      case "set_codex_thread":
        callbackState.activeCodexThreadId = ev.threadId;
        break;
      case "mark_first_assistant":
        clearThinkingStep();
        callbackState.waitingForFirstAssistantEvent = false;
        break;
    }
  }
  return true;
}
function parseStreamEvent(line) {
  const event = tryParseJsonObject(line);
  if (!event) return false;
  try {
    completeStatusOnNonStatusMessage(event);
    if (consumesClaudeSdkTaxonomyMessage(event)) {
      applyCanonicalEvents(parseClaudeSdkTaxonomy(event));
      return true;
    }
    return applyCanonicalEvents(parseToCanonical(event, PROVIDER));
  } catch {
    return false;
  }
}
function appendStreamedContent(text, isBlockBoundary = false) {
  const before = callbackState.currentStreamedContent;
  writeStreamedContent(text, isBlockBoundary);
  appendResponseText(callbackState.currentStreamedContent.slice(before.length));
}
function writeStreamedContent(text, isBlockBoundary) {
  const nextText = String(text);
  if (!nextText) {
    return;
  }
  if (nextText.startsWith(callbackState.currentStreamedContent)) {
    callbackState.currentStreamedContent = nextText;
    return;
  }
  if (isBlockBoundary && callbackState.currentStreamedContent.length > 0 && !callbackState.currentStreamedContent.endsWith("\\n") && !nextText.startsWith("\\n")) {
    callbackState.currentStreamedContent += "\\n\\n";
  }
  callbackState.currentStreamedContent += nextText;
}

// packages/backend/callback-src/runtime/heartbeats.ts
import { writeFileSync as writeFileSync7 } from "fs";
import { freemem, loadavg } from "os";

// packages/backend/callback-src/runtime/eventLoopStall.ts
var EVENT_LOOP_STALL_LOG_MS = 3e4;
function measureTickStallMs(input) {
  const lateBy = input.now - input.previousTickAt - input.intervalMs;
  return lateBy > input.toleranceMs ? lateBy : 0;
}

// packages/backend/callback-src/runtime/remoteTurn.ts
var ABORT_TIMEOUT_MS = 2500;
var abortHeldTurn = null;
async function abortRemoteTurn() {
  const abort = abortHeldTurn;
  if (abort === null) return;
  abortHeldTurn = null;
  await Promise.race([abort().catch(() => void 0), sleep(ABORT_TIMEOUT_MS)]);
}
function abortThenExit() {
  void abortRemoteTurn().then(() => process.exit(143));
}
function holdRemoteTurn(abort) {
  abortHeldTurn = abort;
  process.once("SIGTERM", abortThenExit);
  return () => {
    abortHeldTurn = null;
    process.off("SIGTERM", abortThenExit);
  };
}

// packages/backend/callback-src/runtime/branchWatcher.ts
import { statSync as statSync3, watch } from "fs";
var GIT_TIMEOUT_MS = 5e3;
var POLL_INTERVAL_MS = 15e3;
var DEBOUNCE_MS = 300;
function resolveBranchTarget(field, id) {
  if (typeof id !== "string" || id.length === 0) return null;
  if (field === "chatId") return { kind: "sessionChat", chatId: id };
  return null;
}
function formatBranch(abbrevRef, shortSha) {
  const ref = abbrevRef.trim();
  if (ref.length === 0) return null;
  if (ref !== "HEAD") return ref;
  const sha = shortSha.trim();
  return sha.length > 0 ? sha : null;
}
function sameState(a, b) {
  return a.branch === b.branch && a.sync?.uncommittedFiles === b.sync?.uncommittedFiles && a.sync?.unpushedCommits === b.sync?.unpushedCommits;
}
function decideGitStateReport(input) {
  if (input.current === null) return null;
  if (input.lastReported !== null && sameState(input.current, input.lastReported)) {
    return null;
  }
  return input.current;
}
function readWatchedBranch() {
  const abbrev = readCurrentBranch({ timeoutMs: GIT_TIMEOUT_MS });
  if (abbrev !== "HEAD") return formatBranch(abbrev, "");
  const short = git(["rev-parse", "--short", "HEAD"], {
    timeoutMs: GIT_TIMEOUT_MS
  });
  return formatBranch(abbrev, short.ok ? short.stdout : "");
}
function readGitSync() {
  const status = git(
    ["status", "--porcelain", "--", ".", ...COMMIT_EXCLUDE_PATHSPECS],
    { timeoutMs: GIT_TIMEOUT_MS }
  );
  const ahead = git(
    ["rev-list", "--count", "HEAD", "--not", "--remotes=origin"],
    { timeoutMs: GIT_TIMEOUT_MS }
  );
  const unpushedCommits = Number(ahead.stdout);
  if (!status.ok || !ahead.ok || !Number.isSafeInteger(unpushedCommits)) {
    return null;
  }
  const uncommittedFiles = status.stdout.length === 0 ? 0 : status.stdout.split("\\n").length;
  return { uncommittedFiles, unpushedCommits };
}
function readGitState() {
  const branch = readWatchedBranch();
  if (branch === null) return null;
  return { branch, sync: readGitSync() };
}
var target = null;
var lastReported = null;
var debounceTimer = null;
var checkInFlight = false;
var recheckQueued = false;
var started = false;
async function runCheckLoop() {
  const activeTarget = target;
  if (activeTarget === null) return;
  if (checkInFlight) {
    recheckQueued = true;
    return;
  }
  checkInFlight = true;
  recheckQueued = false;
  try {
    let again = true;
    while (again) {
      again = false;
      const state = decideGitStateReport({
        current: readGitState(),
        lastReported
      });
      if (state !== null) {
        try {
          await callConvexWithRetry("mutation", "sandboxGit:reportBranch", {
            target: activeTarget,
            branch: state.branch,
            ...state.sync ? { sync: state.sync } : {}
          });
          lastReported = state;
        } catch (error) {
          log(
            "branchWatcher: report failed: " + (error instanceof Error ? error.message : String(error))
          );
        }
      }
      if (recheckQueued) {
        recheckQueued = false;
        again = true;
      }
    }
  } finally {
    checkInFlight = false;
  }
}
function scheduleCheck() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runCheckLoop();
  }, DEBOUNCE_MS);
  debounceTimer.unref();
}
function watchHeadIn(gitDir) {
  try {
    const headWatcher = watch(gitDir, (_event, filename) => {
      if (filename !== "HEAD") return;
      scheduleCheck();
    });
    headWatcher.unref();
  } catch (error) {
    log(
      "branchWatcher: fs.watch unavailable, polling only: " + (error instanceof Error ? error.message : String(error))
    );
  }
}
function requestGitStateCheck() {
  if (!started) return;
  scheduleCheck();
}
function startBranchWatcher() {
  if (started) return;
  started = true;
  target = resolveBranchTarget(ENTITY_ID_FIELD, ENTITY_ID);
  if (target === null) {
    log(
      "branchWatcher: disabled \\u2014 no reportable entity (field=" + (ENTITY_ID_FIELD ?? "none") + ")"
    );
    return;
  }
  const gitDir = WORK_DIR + "/.git";
  let gitDirIsDirectory = false;
  try {
    gitDirIsDirectory = statSync3(gitDir).isDirectory();
  } catch {
    gitDirIsDirectory = false;
  }
  if (gitDirIsDirectory) {
    watchHeadIn(gitDir);
  } else {
    log("branchWatcher: " + gitDir + " is not a directory; polling only");
  }
  const pollInterval = setInterval(() => {
    void runCheckLoop();
  }, POLL_INTERVAL_MS);
  pollInterval.unref();
  void runCheckLoop();
}

// packages/backend/callback-src/runtime/turnPersist.ts
var PUSH_TIMEOUT_MS = 6e4;
var COMMIT_ADD_ARGS = ["add", "-A", "--", ...COMMIT_EXCLUDE_PATHSPECS];
function localBranchRewroteOwnHistory(branch, remoteRef) {
  const remoteTip = git(["rev-parse", "--verify", remoteRef]);
  const reflog = git(["reflog", "show", "--format=%H", \`refs/heads/\${branch}\`]);
  if (!remoteTip.ok || !reflog.ok || remoteTip.stdout.length === 0) {
    return false;
  }
  return reflog.stdout.split("\\n").map((line) => line.trim()).includes(remoteTip.stdout);
}
function isMissingRemoteRef(message) {
  const lower = message.toLowerCase();
  return lower.includes("couldn't find remote ref") || lower.includes("could not find remote ref");
}
function isNonFastForwardPush(message) {
  const lower = message.toLowerCase();
  return lower.includes("non-fast-forward") || lower.includes("fetch first") || lower.includes("[rejected]") && lower.includes("failed to push");
}
function synchronizeForPush(branch) {
  const remoteRef = \`refs/remotes/origin/\${branch}\`;
  const fetch2 = git(
    [
      "fetch",
      "--no-tags",
      "origin",
      \`+refs/heads/\${branch}:\${remoteRef}\`
    ],
    { timeoutMs: PUSH_TIMEOUT_MS }
  );
  if (!fetch2.ok) {
    if (isMissingRemoteRef(fetch2.out)) {
      git(["update-ref", "-d", remoteRef]);
      return { status: "ready", remoteExists: false };
    }
    log(\`persistTurnWork: fetch failed: \${fetch2.out.slice(0, 200)}\`);
    return { status: "failed" };
  }
  const divergence = git([
    "rev-list",
    "--left-right",
    "--count",
    \`\${remoteRef}...refs/heads/\${branch}\`
  ]);
  if (!divergence.ok) {
    log(
      \`persistTurnWork: divergence check failed: \${divergence.out.slice(0, 200)}\`
    );
    return { status: "failed" };
  }
  if (/^0\\s+\\d+\$/.test(divergence.stdout)) {
    return { status: "ready", remoteExists: true };
  }
  if (/^[1-9]\\d*\\s+0\$/.test(divergence.stdout)) {
    const fastForward = git(["merge", "--ff-only", remoteRef]);
    if (fastForward.ok) {
      return { status: "ready", remoteExists: true };
    }
    log(
      \`persistTurnWork: fast-forward failed: \${fastForward.out.slice(0, 200)}\`
    );
    return { status: "failed" };
  }
  if (/^[1-9]\\d*\\s+[1-9]\\d*\$/.test(divergence.stdout)) {
    if (localBranchRewroteOwnHistory(branch, remoteRef)) {
      log(
        \`persistTurnWork: skipped merge \\u2014 local branch rewrote its own history vs origin/\${branch}; left to the workflow publish\`
      );
      return { status: "failed" };
    }
    const merge = git(["merge", "--no-edit", remoteRef], {
      timeoutMs: PUSH_TIMEOUT_MS
    });
    if (merge.ok) {
      return { status: "ready", remoteExists: true };
    }
    git(["merge", "--abort"]);
    log(\`persistTurnWork: merge failed: \${merge.out.slice(0, 200)}\`);
    return { status: "failed" };
  }
  log(\`persistTurnWork: unexpected divergence: \${divergence.out}\`);
  return { status: "failed" };
}
function tipAlreadyPublished(exclusion) {
  const unpushed = git(["rev-list", "--count", "HEAD", "--not", ...exclusion]);
  return unpushed.ok && unpushed.stdout === "0";
}
function persistTurnWork() {
  if (RUN_ID) return;
  try {
    if (isReadOnlyCheckout()) {
      restoreReadOnlyCheckout();
    } else {
      commitAndPushTurnWork();
    }
  } finally {
    requestGitStateCheck();
  }
}
function restoreReadOnlyCheckout() {
  const branch = readGitConfig(CHAT_BRANCH_GIT_CONFIG);
  if (!isEvaOwnedBranch(branch)) return;
  const remoteRef = \`refs/remotes/origin/\${branch}\`;
  const fetch2 = git(
    ["fetch", "--no-tags", "origin", \`+refs/heads/\${branch}:\${remoteRef}\`],
    { timeoutMs: PUSH_TIMEOUT_MS }
  );
  if (!fetch2.ok) {
    log(\`persistTurnWork: read-only fetch failed: \${fetch2.out.slice(0, 200)}\`);
  }
  const from = readCurrentBranch();
  const reset = git(["switch", "--discard-changes", "-C", branch, remoteRef]);
  log(
    \`persistTurnWork: read-only checkout \${from} -> origin/\${branch} \${reset.ok ? "ok" : "failed: " + reset.out.slice(0, 200)}\`
  );
}
function settleTurnCheckout() {
  const pinnedBranch = readGitConfig(AUTO_PUBLISH_BRANCH_GIT_CONFIG);
  const currentAtStart = readCurrentBranch();
  const chatBranch = readGitConfig(CHAT_BRANCH_GIT_CONFIG) || pinnedBranch || (isEvaOwnedBranch(currentAtStart) ? currentAtStart : "");
  if (!isEvaOwnedBranch(chatBranch)) return null;
  for (let step = 0; step < 2; step += 1) {
    const currentBranch = step === 0 ? currentAtStart : readCurrentBranch();
    const plan = planBranchPublish({
      currentBranch,
      chatBranch,
      chatBranchExists: git([
        "show-ref",
        "--verify",
        "--quiet",
        \`refs/heads/\${chatBranch}\`
      ]).ok,
      pinned: pinnedBranch === chatBranch,
      strayCommits: isDetachedHead(currentBranch) ? Number(
        git(["rev-list", "--count", "HEAD", "--not", "--branches", "--remotes"]).stdout
      ) || 0 : 0
    });
    switch (plan.action) {
      case "publish":
        return plan.branch;
      case "switch-to-chat": {
        const sw = git(["switch", chatBranch]);
        log(
          \`persistTurnWork: detached HEAD; switch to \${chatBranch} \${sw.ok ? "ok" : "failed: " + sw.out.slice(0, 200)}\`
        );
        if (!sw.ok) return null;
        break;
      }
      case "create-chat":
        log(\`persistTurnWork: skipped \\u2014 no local \${chatBranch}; left to the workflow publish\`);
        return null;
      case "skip":
      case "refuse":
        log(\`persistTurnWork: skipped \\u2014 \${plan.reason}\`);
        return null;
    }
  }
  return null;
}
function commitAndPushTurnWork() {
  const startedAt = Date.now();
  const branch = settleTurnCheckout();
  if (branch === null) return;
  const dirty = git(["status", "--porcelain"]);
  if (dirty.ok && dirty.out.length > 0) {
    git(COMMIT_ADD_ARGS);
    const staged = git(["diff", "--cached", "--quiet"]);
    if (!staged.ok) {
      const commit = git([
        "commit",
        "-m",
        "task: checkpoint uncommitted work at turn end"
      ]);
      log(
        \`persistTurnWork: auto-commit \${commit.ok ? "created" : "failed: " + commit.out.slice(0, 200)}\`
      );
    }
  }
  if (tipAlreadyPublished([\`refs/remotes/origin/\${branch}\`])) return;
  const refspec = \`refs/heads/\${branch}:refs/heads/\${branch}\`;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const sync = synchronizeForPush(branch);
    if (sync.status === "failed") return;
    const exclusion = sync.remoteExists ? [\`refs/remotes/origin/\${branch}\`] : ["--remotes=origin"];
    if (tipAlreadyPublished(exclusion)) return;
    const push = git(["push", "origin", refspec], {
      timeoutMs: PUSH_TIMEOUT_MS
    });
    if (push.ok) {
      log(
        \`persistTurnWork: push ok branch=\${branch} in \${Date.now() - startedAt}ms\`
      );
      return;
    }
    if (attempt < 2 && isNonFastForwardPush(push.out)) {
      log(
        \`persistTurnWork: remote moved during push; refetching branch=\${branch}\`
      );
      continue;
    }
    log(
      \`persistTurnWork: push failed: \${push.out.slice(0, 200)} branch=\${branch} in \${Date.now() - startedAt}ms\`
    );
    return;
  }
}

// packages/backend/callback-src/runtime/heartbeats.ts
var flushInterval = null;
var heartbeatInterval = null;
var activeFlush = null;
var flushRequested = false;
var forceRequested = false;
var lastSentShape = "";
var TEXT_ONLY_SEND_INTERVAL_MS = 1e3;
var heartbeatChain = Promise.resolve();
function oneAtATime(send) {
  const next = heartbeatChain.then(send, send);
  heartbeatChain = next.then(
    () => void 0,
    () => void 0
  );
  return next;
}
function streamingShape() {
  const complete = callbackState.accumulatedSteps.filter(
    (step) => step.status === "complete"
  ).length;
  return [
    callbackState.accumulatedSteps.length,
    complete,
    callbackState.transientThinkingStep?.label ?? "",
    callbackState.pendingQuestionData
  ].join("|");
}
function ownsHeartbeatLease() {
  return canSendTurnHeartbeat(getTurnOwnership());
}
function buildStreamingPayload() {
  return serializeSteps(
    callbackState.transientThinkingStep ? [...callbackState.accumulatedSteps, callbackState.transientThinkingStep] : callbackState.accumulatedSteps
  );
}
function markHeartbeatSuccess(payload, shape, content) {
  callbackState.lastSentPayload = payload;
  lastSentShape = shape;
  callbackState.lastSentContent = content;
  callbackState.lastStreamingSentAt = Date.now();
  if (callbackState.consecutiveHeartbeatFailures > 0) {
    console.error(
      "Heartbeat recovered after " + callbackState.consecutiveHeartbeatFailures + " consecutive failures"
    );
  }
  callbackState.consecutiveHeartbeatFailures = 0;
  callbackState.heartbeatFailureStreakStartedAt = 0;
}
function noteHeartbeatFailure(error) {
  const message = error instanceof Error ? error.message : String(error);
  callbackState.consecutiveHeartbeatFailures++;
  if (callbackState.consecutiveHeartbeatFailures === 1) {
    callbackState.heartbeatFailureStreakStartedAt = Date.now();
  }
  log(
    "Heartbeat failed (consecutive: " + callbackState.consecutiveHeartbeatFailures + "): " + message
  );
  if (callbackState.consecutiveHeartbeatFailures === 2 || callbackState.consecutiveHeartbeatFailures === 4) {
    log(
      "[streaming-heartbeat] degraded: " + callbackState.consecutiveHeartbeatFailures + " consecutive post-retry failures (burstFatal>=" + HEARTBEAT_FATAL_BURST + " or slowFatal>=" + HEARTBEAT_FATAL_SLOW_COUNT + " over " + HEARTBEAT_FATAL_SLOW_WINDOW_MS + "ms)"
    );
  }
  if (callbackState.fatalHeartbeatErrorMessage) {
    return;
  }
  const streakAge = callbackState.heartbeatFailureStreakStartedAt > 0 ? Date.now() - callbackState.heartbeatFailureStreakStartedAt : 0;
  const burstFatal = callbackState.consecutiveHeartbeatFailures >= HEARTBEAT_FATAL_BURST;
  const slowFatal = callbackState.consecutiveHeartbeatFailures >= HEARTBEAT_FATAL_SLOW_COUNT && streakAge >= HEARTBEAT_FATAL_SLOW_WINDOW_MS;
  const absoluteFatal = callbackState.consecutiveHeartbeatFailures >= HEARTBEAT_ABSOLUTE_MAX_FAILURES;
  if (burstFatal || slowFatal || absoluteFatal) {
    callbackState.fatalHeartbeatErrorMessage = "Lost streaming heartbeat after " + String(callbackState.consecutiveHeartbeatFailures) + " consecutive failures: " + message;
    log(callbackState.fatalHeartbeatErrorMessage);
  }
}
async function sendStreamingHeartbeatUpdate(payload) {
  if (!ownsHeartbeatLease()) return true;
  try {
    const shape = streamingShape();
    const content = callbackState.currentStreamedContent;
    const question = callbackState.pendingQuestionData || void 0;
    await oneAtATime(
      () => callStreamingHeartbeat(STREAMING_ENTITY_ID ?? "", payload, content, question)
    );
    markHeartbeatSuccess(payload, shape, content);
    return true;
  } catch (error) {
    noteHeartbeatFailure(error instanceof Error ? error : String(error));
    return false;
  }
}
async function flushStreamingPass(force) {
  if (!ownsHeartbeatLease()) {
    void flushBackgroundShellQueue();
    return;
  }
  if (callbackState.rawOutput.length > callbackState.lastProcessed) {
    const pending = callbackState.rawOutput.slice(callbackState.lastProcessed);
    const lastNewline = pending.lastIndexOf("\\n");
    if (lastNewline >= 0) {
      callbackState.lastProcessed += lastNewline + 1;
      for (const line of pending.slice(0, lastNewline).split("\\n")) {
        const clean = line.trim();
        if (!clean) continue;
        if (parseStreamEvent(clean)) {
          callbackState.parsedStreamEventCount++;
        }
      }
    }
  }
  const payload = buildStreamingPayload();
  const contentChanged = callbackState.currentStreamedContent !== callbackState.lastSentContent;
  const activityChanged = payload !== callbackState.lastSentPayload;
  const shapeChanged = streamingShape() !== lastSentShape;
  if (shapeChanged || contentChanged || activityChanged) {
    if (force || shapeChanged || Date.now() - callbackState.lastStreamingSentAt >= TEXT_ONLY_SEND_INTERVAL_MS) {
      await sendStreamingHeartbeatUpdate(payload);
    }
  } else if (callbackState.inFlightToolUses > 0 && Date.now() - callbackState.lastStreamingSentAt > 15e3) {
    const entityId = STREAMING_ENTITY_ID ?? "";
    if (entityId) {
      await oneAtATime(() => callStreamingHeartbeatTouch(entityId));
      callbackState.lastStreamingSentAt = Date.now();
    }
  }
  void flushBackgroundShellQueue();
}
async function drainRequestedFlushes() {
  callbackState.flushInProgress = true;
  try {
    do {
      const force = forceRequested;
      flushRequested = false;
      forceRequested = false;
      await flushStreamingPass(force);
    } while (flushRequested);
  } finally {
    callbackState.flushInProgress = false;
  }
}
function flushStreaming(options = {}) {
  flushRequested = true;
  if (options.force) forceRequested = true;
  if (activeFlush) return activeFlush;
  const flush = drainRequestedFlushes();
  activeFlush = flush;
  const clearActiveFlush = () => {
    if (activeFlush === flush) activeFlush = null;
  };
  void flush.then(clearActiveFlush, clearActiveFlush);
  return flush;
}
var PING_STUCK_MS = 45e3;
async function heartbeatPing() {
  if (!ownsHeartbeatLease()) return;
  if (callbackState.pingInProgress && callbackState.pingStartedAt > 0 && Date.now() - callbackState.pingStartedAt < PING_STUCK_MS) {
    return;
  }
  if (callbackState.pingInProgress) {
    console.warn(
      "[streaming-heartbeat] pingInProgress stuck past timeout, resetting"
    );
    callbackState.pingInProgress = false;
  }
  if (Date.now() - callbackState.lastStreamingSentAt < 1e4) return;
  callbackState.pingInProgress = true;
  callbackState.pingStartedAt = Date.now();
  try {
    if (callbackState.waitingForFirstAssistantEvent) {
      const startupStep = buildClaudeStartupStep();
      updateThinkingStep(startupStep.label, startupStep.detail);
    }
    if (callbackState.waitingForFirstAssistantEvent || callbackState.transientThinkingStep) {
      const payload = buildStreamingPayload();
      if (payload !== callbackState.lastSentPayload || callbackState.currentStreamedContent !== callbackState.lastSentContent || streamingShape() !== lastSentShape) {
        await sendStreamingHeartbeatUpdate(payload);
        return;
      }
    }
    const entityId = STREAMING_ENTITY_ID ?? "";
    if (!entityId) return;
    await oneAtATime(() => callStreamingHeartbeatTouch(entityId));
    callbackState.lastStreamingSentAt = Date.now();
    callbackState.consecutiveHeartbeatFailures = 0;
    callbackState.heartbeatFailureStreakStartedAt = 0;
  } catch (error) {
    noteHeartbeatFailure(error instanceof Error ? error : String(error));
  } finally {
    callbackState.pingInProgress = false;
    callbackState.pingStartedAt = 0;
  }
}
async function initialHeartbeat() {
  if (!ownsHeartbeatLease()) {
    log("initialHeartbeat skipped: daemon is waiting to claim a turn");
    return;
  }
  const startedAt = Date.now();
  let attempt = 0;
  while (attempt <= 1) {
    try {
      const payload = buildStreamingPayload();
      const shape = streamingShape();
      const content = callbackState.currentStreamedContent;
      await callStreamingHeartbeat(
        STREAMING_ENTITY_ID ?? "",
        payload,
        callbackState.currentStreamedContent,
        callbackState.pendingQuestionData || void 0
      );
      markHeartbeatSuccess(payload, shape, content);
      log(
        "initialHeartbeat succeeded in " + String(Date.now() - startedAt) + "ms attempts=" + String(attempt + 1)
      );
      return;
    } catch (e) {
      attempt++;
      if (attempt > 1) throw e;
      await new Promise((r) => setTimeout(r, 1e3));
    }
  }
}
var HEARTBEAT_TICK_MS = 1e4;
var lastHeartbeatTickAt = 0;
function logEventLoopStall(now) {
  const stalledMs = measureTickStallMs({
    previousTickAt: lastHeartbeatTickAt,
    now,
    intervalMs: HEARTBEAT_TICK_MS,
    toleranceMs: EVENT_LOOP_STALL_LOG_MS
  });
  lastHeartbeatTickAt = now;
  if (stalledMs === 0) return;
  const mb = (bytes) => String(Math.round(bytes / 1024 / 1024));
  const memory = process.memoryUsage();
  log(
    "event loop stalled for " + stalledMs + "ms (rss=" + mb(memory.rss) + "MB heapUsed=" + mb(memory.heapUsed) + "MB freemem=" + mb(freemem()) + "MB loadavg=" + loadavg().map((n) => n.toFixed(2)).join(",") + ")"
  );
}
function startStreamingLoops() {
  flushInterval = setInterval(() => {
    void flushStreaming().then(enforceTurnLease);
  }, 150);
  lastHeartbeatTickAt = Date.now();
  heartbeatInterval = setInterval(() => {
    logEventLoopStall(Date.now());
    void heartbeatPing().then(enforceTurnLease);
  }, HEARTBEAT_TICK_MS);
}
async function stopStreamingLoops() {
  if (callbackState.streamingLoopsStopped) return;
  callbackState.streamingLoopsStopped = true;
  if (flushInterval) clearInterval(flushInterval);
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  await flushStreaming({ force: true });
}
var LEASE_EXIT_GRACE_MS = 500;
var leaseExitScheduled = false;
function enforceTurnLease() {
  const decision = decideTurnLeaseExit({
    terminalReason: getLeaseTerminalReason(),
    exitScheduled: leaseExitScheduled
  });
  if (decision.action === "continue") return false;
  if (decision.action === "wait") return true;
  leaseExitScheduled = true;
  log("exiting: turn lease terminal (" + decision.reason + ")");
  if (flushInterval) clearInterval(flushInterval);
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  callbackState.streamingLoopsStopped = true;
  const remoteTurnAborted = abortRemoteTurn();
  if (decision.reason !== "superseded") {
    log(
      "persisting turn work before lease-terminal exit (" + decision.reason + ")"
    );
    persistTurnWork();
  }
  void Promise.all([remoteTurnAborted, sleep(LEASE_EXIT_GRACE_MS)]).then(
    () => process.exit(0)
  );
  return true;
}
async function setFinalizingState() {
  markLastComplete();
  callbackState.lastStepType = "thinking";
  try {
    await sendStreamingHeartbeatUpdate(buildStreamingPayload());
  } catch {
  }
  return enforceTurnLease();
}
async function runPreflightHeartbeat() {
  try {
    await initialHeartbeat();
    try {
      writeFileSync7(READY_FILE, String(Date.now()));
      log(
        "ready file written after " + String(Date.now() - SCRIPT_STARTED_AT) + "ms"
      );
    } catch {
    }
    return true;
  } catch (error) {
    console.error("Callback preflight failed:", String(error));
    return false;
  }
}

// packages/backend/callback-src/runtime/daemonProcess.ts
var CALLBACK_FINGERPRINT_PATH = "/tmp/eva-callback-fp";
var DAEMON_CLAIM_POLL_TIMING = {
  idleExitMs: 45 * 60 * 1e3,
  fencePollIntervalMs: 5e3,
  fastPollIntervalMs: 50,
  busyPollIntervalMs: 250,
  idlePollIntervalMs: 1e3,
  fastPollWindowMs: 3e4
};
function selectClaimPollIntervalMs(params) {
  if (params.busy) return DAEMON_CLAIM_POLL_TIMING.busyPollIntervalMs;
  const now = params.now ?? Date.now();
  const recentlyActive = now - params.lastIdleActivityAtMs < DAEMON_CLAIM_POLL_TIMING.fastPollWindowMs;
  return recentlyActive ? DAEMON_CLAIM_POLL_TIMING.fastPollIntervalMs : DAEMON_CLAIM_POLL_TIMING.idlePollIntervalMs;
}
function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
function isCallbackRunnerPid(pid) {
  if (!pidAlive(pid)) return false;
  try {
    return readFileSync6(\`/proc/\${pid}/cmdline\`, "utf8").includes(
      "run-design.mjs"
    );
  } catch {
    return true;
  }
}
function writeOomScoreAdj(target2, score) {
  if (target2 !== "self" && !target2) return;
  const path3 = target2 === "self" ? "/proc/self/oom_score_adj" : \`/proc/\${target2}/oom_score_adj\`;
  try {
    writeFileSync8(path3, score);
  } catch {
  }
}
function callbackBundleWentStale(expectedFingerprint) {
  if (!expectedFingerprint) return false;
  try {
    return readFileSync6(CALLBACK_FINGERPRINT_PATH, "utf8").trim() !== expectedFingerprint;
  } catch {
    return false;
  }
}
function callbackScriptWentStale() {
  return callbackBundleWentStale(CALLBACK_SCRIPT_FP);
}
function readPidFromFile(pidPath) {
  try {
    return Number(readFileSync6(pidPath, "utf8").trim());
  } catch {
    return Number.NaN;
  }
}
function buildEntityMutationArgs(entityIdField, entityId, fields) {
  return {
    [entityIdField ?? "sessionId"]: entityId ?? "",
    ...fields
  };
}
function entityMutationArgs(fields) {
  return buildEntityMutationArgs(ENTITY_ID_FIELD, ENTITY_ID, fields);
}
function claimDaemonPidfileBoot(params) {
  const currentPid = params.currentPid ?? process.pid;
  const rivalPid = readPidFromFile(params.paths.pid);
  if (!Number.isNaN(rivalPid) && rivalPid !== currentPid && isCallbackRunnerPid(rivalPid)) {
    return { status: "rival_alive", rivalPid };
  }
  writeFileSync8(params.paths.pid, String(currentPid));
  writeFileSync8(params.paths.entity, params.entityId);
  writeFileSync8(params.paths.opts, params.optsSig);
  return { status: "claimed" };
}
function cleanOwnedDaemonMarkers(params) {
  const currentPid = params.currentPid ?? process.pid;
  if (readPidFromFile(params.paths.pid) !== currentPid) return;
  const targets = [params.paths.pid, params.paths.entity, params.paths.opts];
  for (const path3 of targets) {
    try {
      unlinkSync(path3);
    } catch {
    }
  }
}
function cleanOwnedMarkers(paths2) {
  cleanOwnedDaemonMarkers({ paths: paths2 });
}
function startDaemonDepositionFence(params) {
  let deposedLogged = false;
  const timer = setInterval(() => {
    const owner = params.readOwnerPid();
    if (owner === process.pid) {
      deposedLogged = false;
      return;
    }
    const ownerLabel = Number.isNaN(owner) ? "none" : String(owner);
    if (params.hasActiveWork()) {
      if (!deposedLogged) {
        deposedLogged = true;
        params.log(
          \`\${params.logPrefix}: deposed (pidfile owner=\${ownerLabel}) \\u2014 exiting after active turn\`
        );
      }
      return;
    }
    params.log(
      \`\${params.logPrefix}: deposed (pidfile owner=\${ownerLabel}) \\u2014 exiting\`
    );
    params.onDeposedIdle();
  }, params.pollIntervalMs);
  timer.unref?.();
  return {
    stop: () => {
      clearInterval(timer);
    }
  };
}
async function bootWarmDaemon(params) {
  const { paths: paths2, logPrefix } = params;
  const bootClaim = claimDaemonPidfileBoot({
    paths: paths2,
    entityId: ENTITY_ID ?? "",
    optsSig: DAEMON_OPTS_SIG
  });
  if (bootClaim.status === "rival_alive") {
    log(
      \`\${logPrefix}: rival daemon pid=\${bootClaim.rivalPid} already owns \${paths2.pid} \\u2014 exiting\`
    );
    process.exit(0);
  }
  startDaemonDepositionFence({
    readOwnerPid: () => readPidFromFile(paths2.pid),
    hasActiveWork: params.hasActiveWork,
    pollIntervalMs: DAEMON_CLAIM_POLL_TIMING.fencePollIntervalMs,
    log,
    logPrefix,
    onDeposedIdle: params.onDeposedIdle
  });
  const [preflightOk2] = await Promise.all([
    runPreflightHeartbeat(),
    refreshDaemonGithubTokenFromEnv()
  ]);
  if (!preflightOk2) {
    log(\`\${logPrefix}: preflight failed\`);
    process.exit(1);
  }
}

// packages/backend/callback-src/runtime/steering.ts
var pendingAcks = [];
function readSteers(result) {
  const payload = unwrapConvexMutationPayload(result);
  const field = payload?.steers;
  if (!Array.isArray(field)) return [];
  const steers = [];
  for (const item of field) {
    if (!isJsonObject(item)) {
      continue;
    }
    const { id, text, prompt } = item;
    if (typeof id === "string" && typeof text === "string") {
      steers.push({ id, text, prompt: typeof prompt === "string" ? prompt : text });
    }
  }
  return steers;
}
function steerClaimArgs(acceptSteer) {
  return pendingAcks.length > 0 ? { acceptSteer, steerAcks: [...pendingAcks] } : { acceptSteer };
}
function confirmSteerAcks(sent) {
  const confirmed = new Set(sent.steerAcks);
  const waiting = pendingAcks.filter((ack) => !confirmed.has(ack));
  pendingAcks.splice(0, pendingAcks.length, ...waiting);
}
async function flushSteerAcks() {
  const sent = steerClaimArgs(false);
  if (sent.steerAcks === void 0 || !CLAIM_MUTATION) return;
  try {
    await callConvexWithRetry(
      "mutation",
      CLAIM_MUTATION,
      entityMutationArgs({ ...sent, acksOnly: true })
    );
    confirmSteerAcks(sent);
  } catch (error) {
    log(
      "daemon: steer confirmation failed \\u2014 " + (error instanceof Error ? error.message : String(error))
    );
  }
}
async function deliverSteers(steers, inject) {
  for (const steer of steers) {
    const delivered = await inject(steer.prompt).catch(() => false);
    if (delivered) pushSteerStep(steer.text);
    pendingAcks.push({ id: steer.id, delivered });
  }
}

// packages/backend/callback-src/runtime/recordingChapters.ts
var MAX_CHAPTERS = 50;
var MAX_TITLE_LENGTH = 120;
function chaptersFileName(videoFile) {
  return videoFile.replace(/\\.[^.]+\$/, "") + ".chapters.jsonl";
}
function parseRecordingChapters(raw) {
  return raw.split("\\n").flatMap((line) => {
    const { at, title, result } = tryParseJsonObject(line) ?? {};
    if (typeof at !== "number" || at < 0) return [];
    if (typeof title !== "string" || title.trim() === "") return [];
    return [
      {
        at,
        title: redactSecrets(title.trim()).slice(0, MAX_TITLE_LENGTH),
        ...result === "passed" || result === "failed" ? { result } : {}
      }
    ];
  }).sort((a, b) => a.at - b.at).slice(0, MAX_CHAPTERS);
}

// packages/backend/callback-src/runtime/recordingStills.ts
import { execFile } from "child_process";
import { promisify } from "util";
var SAMPLE_SECONDS = 0.2;
var MIN_STILL_SECONDS = 3;
var MEDIAN_RADIUS = 1;
var CHANGED_PIXEL = 10;
var FFMPEG_TIMEOUT_MS = 3e4;
var FILTERS = [
  \`fps=\${1 / SAMPLE_SECONDS}\`,
  "scale='min(480,iw)':-1:flags=area",
  "format=gray",
  \`tmedian=radius=\${MEDIAN_RADIUS}\`,
  \`setpts=PTS+\${MEDIAN_RADIUS * SAMPLE_SECONDS}/TB\`,
  "tblend=all_mode=difference",
  "signalstats",
  "metadata=print:key=lavfi.signalstats.YMAX:file=-"
].join(",");
function parseStillParts(output) {
  const samples = [
    ...output.matchAll(/pts_time:([\\d.]+)\\s+lavfi\\.signalstats\\.YMAX=(\\d+)/g)
  ].map(([, time, difference]) => ({
    time: Number(time),
    changed: Number(difference) >= CHANGED_PIXEL
  }));
  const end = samples.at(-1)?.time ?? 0;
  const changes = samples.filter(({ changed }) => changed).map(({ time }) => time);
  return [0, ...changes].flatMap((from, index) => {
    const next = changes[index];
    const to = next === void 0 ? end : Number((next - SAMPLE_SECONDS).toFixed(1));
    return to - from > MIN_STILL_SECONDS ? [{ from, to }] : [];
  });
}
function withStillParts(chapters, stills) {
  return chapters.map((chapter, index) => {
    const end = chapters[index + 1]?.at ?? Infinity;
    const still = stills.map(({ from, to }) => ({ from: Math.max(from, chapter.at), to: Math.min(to, end) })).filter(({ from, to }) => to - from > MIN_STILL_SECONDS);
    return still.length > 0 ? { ...chapter, still } : chapter;
  });
}
async function findStillParts(videoPath) {
  try {
    const { stdout } = await promisify(execFile)(
      "ffmpeg",
      ["-loglevel", "error", "-i", videoPath, "-vf", FILTERS, "-f", "null", "-"],
      { timeout: FFMPEG_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024 }
    );
    return parseStillParts(stdout);
  } catch (err) {
    log(\`[recording-stills] skipped: \${String(err).slice(0, 200)}\`);
    return [];
  }
}

// packages/backend/callback-src/runtime/completion.ts
import {
  existsSync as existsSync6,
  lstatSync,
  mkdirSync as mkdirSync6,
  readFileSync as readFileSync7,
  readdirSync as readdirSync3,
  renameSync,
  writeFileSync as writeFileSync9
} from "fs";
import { createHash } from "crypto";
function writeDoneFile(status, extras) {
  if (callbackState.doneFileWritten) return;
  callbackState.doneFileWritten = true;
  try {
    const payload = {
      endedAt: Date.now(),
      startedAt: SCRIPT_STARTED_AT,
      durationMs: Date.now() - SCRIPT_STARTED_AT,
      status,
      provider: PROVIDER,
      entityId: ENTITY_ID || null,
      runId: RUN_ID || null,
      resultEventSeen: callbackState.resultEventSeen,
      accumulatedStepCount: callbackState.accumulatedSteps.length,
      parsedStreamEventCount: callbackState.parsedStreamEventCount,
      rawLogBytesWritten: callbackState.rawLogBytesWritten,
      ...extras
    };
    writeFileSync9(DONE_FILE, JSON.stringify(payload));
  } catch (err) {
    console.error(
      "Failed to write done file: " + String(err instanceof Error ? err.message : err)
    );
  }
}
function computeCodexCostUsd(model, inputTokens, cachedInputTokens, outputTokens) {
  const pricing = CODEX_PRICING_PER_MILLION[model];
  if (!pricing) return 0;
  const nonCachedInput = Math.max(0, inputTokens - cachedInputTokens);
  return nonCachedInput * pricing.input / 1e6 + cachedInputTokens * pricing.cached / 1e6 + outputTokens * pricing.output / 1e6;
}
function buildClaudeShapedResult(args) {
  return JSON.stringify({
    type: "result",
    provider: args.provider,
    total_cost_usd: args.totalCostUsd,
    duration_ms: args.durationMs,
    usage: {
      input_tokens: args.inputTokens,
      output_tokens: args.outputTokens,
      cache_read_input_tokens: args.cacheReadInputTokens,
      cache_creation_input_tokens: args.cacheCreationInputTokens
    },
    modelUsage: args.model ? { [args.model]: {} } : {}
  });
}
function buildCodexResultEvent(usage) {
  return buildClaudeShapedResult({
    provider: "codex",
    totalCostUsd: computeCodexCostUsd(
      normalizedCodexModel,
      usage.inputTokens,
      usage.cachedInputTokens,
      usage.outputTokens
    ),
    durationMs: attemptElapsedMs(),
    inputTokens: Math.max(0, usage.inputTokens - usage.cachedInputTokens),
    outputTokens: usage.outputTokens,
    cacheReadInputTokens: usage.cachedInputTokens,
    cacheCreationInputTokens: usage.cacheWriteInputTokens,
    model: normalizedCodexModel
  });
}
function readSyntheticResult(output) {
  const found = {
    sawResult: false,
    resultText: "",
    isError: false,
    durationMs: 0,
    totalCostUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    model: "",
    assistantText: ""
  };
  const readNumberField2 = (source, key) => {
    const value = source[key];
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  };
  const assistantParts = [];
  for (const line of output.split("\\n")) {
    const clean = line.trim();
    if (!clean) continue;
    try {
      const parsed = tryParseJsonObject(clean);
      if (!parsed) continue;
      if (parsed.type === "result") {
        found.sawResult = true;
        found.isError = Boolean(parsed.is_error);
        found.durationMs = readNumberField2(parsed, "duration_ms");
        found.totalCostUsd = readNumberField2(parsed, "total_cost_usd");
        found.model = typeof parsed.model === "string" ? parsed.model : "";
        const resultText = resultEventText(parsed);
        if (resultText !== null) found.resultText = resultText;
        if (parsed.usage && typeof parsed.usage === "object" && !Array.isArray(parsed.usage)) {
          found.inputTokens = readNumberField2(parsed.usage, "input_tokens");
          found.outputTokens = readNumberField2(parsed.usage, "output_tokens");
          found.cacheReadTokens = readNumberField2(
            parsed.usage,
            "cache_read_input_tokens"
          );
          found.cacheWriteTokens = readNumberField2(
            parsed.usage,
            "cache_creation_input_tokens"
          );
        }
        continue;
      }
      if (parsed.type === "assistant" && parsed.message && typeof parsed.message === "object" && !Array.isArray(parsed.message) && Array.isArray(parsed.message.content)) {
        for (const block of parsed.message.content) {
          if (block && typeof block === "object" && !Array.isArray(block) && block.type === "text" && typeof block.text === "string") {
            assistantParts.push(block.text);
          }
        }
      }
    } catch {
    }
  }
  found.assistantText = assistantParts.join("");
  return found;
}
function extractResultEvent(output) {
  if (PROVIDER === "cursor" || PROVIDER === "opencode") {
    const found = readSyntheticResult(output);
    if (found.sawResult) {
      return {
        result: found.resultText || found.assistantText,
        isError: found.isError,
        rawResultEvent: buildClaudeShapedResult({
          provider: PROVIDER,
          totalCostUsd: found.totalCostUsd,
          durationMs: found.durationMs || attemptElapsedMs(),
          inputTokens: found.inputTokens,
          outputTokens: found.outputTokens,
          cacheReadInputTokens: found.cacheReadTokens,
          cacheCreationInputTokens: found.cacheWriteTokens,
          model: found.model || (PROVIDER === "opencode" ? normalizedOpencodeModel : normalizedCursorModel)
        })
      };
    }
    if (found.assistantText) {
      return {
        result: found.assistantText,
        isError: false,
        rawResultEvent: ""
      };
    }
    return null;
  }
  if (PROVIDER === "codex") {
    let finalText2 = "";
    let lastInputTokens = 0;
    let lastCachedInputTokens = 0;
    let lastCacheWriteInputTokens = 0;
    let lastOutputTokens = 0;
    for (const line of output.split("\\n")) {
      const clean = line.trim();
      if (!clean) continue;
      try {
        const parsed = tryParseJsonObject(clean);
        if (!parsed) continue;
        if (parsed.type === "item.completed" && parsed.item && typeof parsed.item === "object" && !Array.isArray(parsed.item) && parsed.item.type === "agent_message") {
          const messageText = getCodexAgentMessageText(parsed.item);
          if (messageText) finalText2 = messageText;
          continue;
        }
        if (parsed.type === "turn.completed" && parsed.usage && typeof parsed.usage === "object" && !Array.isArray(parsed.usage)) {
          const usage = parsed.usage;
          if (typeof usage.input_tokens === "number") {
            lastInputTokens = usage.input_tokens;
          }
          if (typeof usage.cached_input_tokens === "number") {
            lastCachedInputTokens = usage.cached_input_tokens;
          }
          if (typeof usage.cache_write_input_tokens === "number") {
            lastCacheWriteInputTokens = usage.cache_write_input_tokens;
          }
          if (typeof usage.output_tokens === "number") {
            lastOutputTokens = usage.output_tokens;
          }
        }
      } catch {
      }
    }
    if (!finalText2) return null;
    return {
      result: finalText2,
      isError: false,
      rawResultEvent: buildCodexResultEvent({
        inputTokens: lastInputTokens,
        cachedInputTokens: lastCachedInputTokens,
        cacheWriteInputTokens: lastCacheWriteInputTokens,
        outputTokens: lastOutputTokens
      })
    };
  }
  let resultEvent = null;
  for (const line of output.split("\\n")) {
    const clean = line.trim();
    if (!clean) continue;
    try {
      const parsed = tryParseJsonObject(clean);
      if (!parsed) continue;
      if (parsed.type === "result") {
        const withProvider = JSON.stringify({ ...parsed, provider: "claude" });
        resultEvent = {
          result: resultEventText(parsed) ?? "",
          isError: Boolean(parsed.is_error),
          rawResultEvent: withProvider
        };
      }
    } catch {
    }
  }
  return resultEvent;
}
function buildErrorMessage(code2, fatalHeartbeatError, toolStallError, timedOutForMaxRuntime, timedOutForNoOutput, timedOutForFirstEvent, timedOutForFirstAssistant, timedOutAfterFirstText, timedOutForZombie) {
  const agentName = PROVIDER === "codex" ? "Codex SDK" : PROVIDER === "opencode" ? "Opencode SDK" : PROVIDER === "cursor" ? "Cursor SDK" : "Claude CLI";
  if (fatalHeartbeatError) return fatalHeartbeatError;
  if (toolStallError) return toolStallError;
  if (timedOutForZombie) {
    return agentName + " terminated because the agent process entered zombie state (likely a grandchild held stdio open after the agent exited)";
  }
  if (timedOutForMaxRuntime) {
    return agentName + " " + ATTEMPT_MAX_RUNTIME_ERROR_FRAGMENT + " " + MAX_TOTAL_RUNTIME_MS + "ms";
  }
  if (timedOutForFirstEvent) {
    return agentName + " produced no parseable stream-json events within " + FIRST_EVENT_TIMEOUT_MS + "ms";
  }
  if (timedOutForFirstAssistant) {
    return agentName + " initialized but produced no assistant response within " + FIRST_ASSISTANT_EVENT_TIMEOUT_MS + "ms \\u2014 likely MCP initialization or API congestion";
  }
  if (timedOutAfterFirstText) {
    return agentName + " stalled after first text block for " + POST_TEXT_STALL_TIMEOUT_MS + "ms";
  }
  if (timedOutForNoOutput) {
    return agentName + " terminated after no stdout for " + NO_OUTPUT_TIMEOUT_MS + "ms";
  }
  if (code2 === 137 || code2 === 143) {
    return agentName + (code2 === 137 ? " was killed before it finished \\u2014 the sandbox ran out of memory." : " was stopped before it finished \\u2014 the run was interrupted.") + " This usually means the sandbox was stopped or a new message cancelled the run, so nothing was completed. Send the request again on a running sandbox.";
  }
  return agentName + " exited with code " + code2;
}
function providerAttemptWasInterrupted(attempt) {
  return attempt.terminatedBySignal || attempt.code === 137 || attempt.code === 143;
}
function providerAttemptTimedOut(attempt) {
  return attempt.timedOutAfterFirstText || attempt.timedOutForNoOutput || attempt.timedOutForMaxRuntime || attempt.timedOutForFirstEvent || attempt.timedOutForFirstAssistant || attempt.timedOutForZombie || Boolean(attempt.toolStallErrorMessage);
}
function resolveProviderAttemptOutcome(attempt, resultEvent) {
  const agentWasInterrupted = providerAttemptWasInterrupted(attempt);
  const attemptEndedDueToTimeout = providerAttemptTimedOut(attempt);
  const runSucceededWithResult = resultEvent != null && !resultEvent.isError && !agentWasInterrupted;
  if (resultEvent?.isError) {
    return { success: false, error: resultEvent.result };
  }
  if (!runSucceededWithResult && attempt.code !== 0 || attemptEndedDueToTimeout && !runSucceededWithResult) {
    return {
      success: false,
      error: appendDiagnosticTail(
        buildErrorMessage(
          attempt.code,
          callbackState.fatalHeartbeatErrorMessage,
          attempt.toolStallErrorMessage,
          attempt.timedOutForMaxRuntime,
          attempt.timedOutForNoOutput,
          attempt.timedOutForFirstEvent,
          attempt.timedOutForFirstAssistant,
          attempt.timedOutAfterFirstText,
          attempt.timedOutForZombie
        )
      )
    };
  }
  return { success: runSucceededWithResult, error: null };
}
async function drainStreamingAndCompleteSteps() {
  await flushStreaming({ force: true });
  for (const step of callbackState.accumulatedSteps) step.status = "complete";
}
async function reconcileStreamingAndPersist() {
  if (await setFinalizingState()) return true;
  persistTurnWork();
  return false;
}
function buildTurnCompletionPayload(params) {
  const rawResultEvent = params.resultEvent?.rawResultEvent ?? params.rawResultEvent;
  return buildEntityMutationArgs(
    ENTITY_ID_FIELD ?? params.entityFieldFallback,
    ENTITY_ID,
    {
      success: params.success,
      result: params.result,
      error: params.error,
      activityLog: params.activityLog,
      ...RUN_ID ? { runId: RUN_ID } : {},
      ...rawResultEvent ? { rawResultEvent } : {},
      ...callbackState.pendingQuestionData ? { pendingQuestion: callbackState.pendingQuestionData } : {}
    }
  );
}
async function postClaimedTurnFailureCompletion(params) {
  const completionArgs = buildEntityMutationArgs(ENTITY_ID_FIELD, ENTITY_ID, {
    success: false,
    result: null,
    error: params.error,
    activityLog: params.activityLog,
    ...RUN_ID ? { runId: RUN_ID } : {}
  });
  appendClaimedTurnCompletion(completionArgs);
  await sendTurnCompletion(COMPLETION_MUTATION ?? "", completionArgs);
}
function appendDiagnosticTail(message) {
  const details = [];
  const stdoutTail = callbackState.rawOutput.slice(-1500).trim();
  const stderrTail = callbackState.stderrOutput.slice(-1500).trim();
  if (stdoutTail) details.push("stdout tail:\\n" + stdoutTail);
  if (stderrTail) details.push("stderr tail:\\n" + stderrTail);
  if (details.length === 0) {
    details.push(
      "(stdout and stderr were empty \\u2014 the agent likely failed before emitting any events, e.g. invalid model or auth)"
    );
  }
  return message + "\\n\\n" + details.join("\\n\\n");
}
async function uploadMediaFile(filePath, mimeType) {
  const urlRes = await callConvexWithRetry(
    "mutation",
    "screenshots:generateUploadUrl",
    {},
    3
  );
  const urlValue = urlRes && typeof urlRes === "object" && !Array.isArray(urlRes) && urlRes.value && typeof urlRes.value === "string" ? urlRes.value : "";
  if (!urlValue) throw new Error("Missing upload URL");
  const fileData = readFileSync7(filePath);
  const uploadRes = await fetchWithTimeout(
    urlValue,
    {
      method: "POST",
      headers: { "Content-Type": mimeType },
      body: fileData
    },
    3e4
  );
  if (!uploadRes.ok) {
    throw new Error("Upload failed: " + uploadRes.status);
  }
  const uploadJson = await readResponseJson(uploadRes);
  if (uploadJson && typeof uploadJson === "object" && !Array.isArray(uploadJson) && typeof uploadJson.storageId === "string") {
    return uploadJson.storageId;
  }
  throw new Error("Missing storageId in upload response");
}
async function reportChatMedia(uploaded, target2) {
  if (uploaded.length === 0 && !target2.messageId && !target2.turnId) return;
  const mediaArgs = {
    parentId: ENTITY_ID ?? "",
    mediaStorageIds: uploaded.map((item) => item.storageId),
    mediaNames: Object.fromEntries(
      uploaded.map((item) => [item.storageId, item.fileName])
    )
  };
  const withChapters = uploaded.filter((item) => item.chapters?.length);
  if (withChapters.length > 0) {
    mediaArgs.mediaChapters = Object.fromEntries(
      withChapters.map((item) => [item.storageId, item.chapters ?? []])
    );
  }
  if (target2.messageId) mediaArgs.messageId = target2.messageId;
  if (target2.turnId) mediaArgs.turnId = target2.turnId;
  await callConvexWithRetry("action", "screenshots:attachMedia", mediaArgs, 3);
}
var REDACTED_COMPLETION_FIELDS = [
  "result",
  "error",
  "rawResultEvent"
];
async function sendTurnCompletion(mutation, args) {
  for (const field of REDACTED_COMPLETION_FIELDS) {
    const value = args[field];
    if (typeof value === "string") args[field] = redactSecrets(value);
  }
  await flushSteerAcks();
  appendTurnCheckpoint(args);
  releaseTurnLeaseForCompletion();
  await callConvexWithRetry("mutation", mutation, args);
}
async function deliverCompletionWithMedia(completionArgs) {
  const { turnId } = completionArgs;
  await sendTurnCompletion(COMPLETION_MUTATION ?? "", completionArgs);
  if (!RUN_ID) {
    await uploadAndAttachSandboxMedia(
      typeof turnId === "string" ? { turnId } : {}
    );
  }
}
function harvestableFile(dir, file) {
  if (file === "." || file === ".." || file.includes("/")) return null;
  try {
    if (!lstatSync(dir).isDirectory()) return null;
    const fp = dir + "/" + file;
    const st = lstatSync(fp);
    return st.isFile() && st.nlink === 1 ? fp : null;
  } catch {
    return null;
  }
}
function archivePostedFile(dir, file) {
  const postedDir = dir + "/.posted";
  mkdirSync6(postedDir, { recursive: true });
  renameSync(dir + "/" + file, postedDir + "/" + file);
}
async function readChapters(chaptersPath, videoPath) {
  const chapters = parseRecordingChapters(readFileSync7(chaptersPath, "utf8"));
  return chapters.length > 0 ? withStillParts(chapters, await findStillParts(videoPath)) : chapters;
}
async function uploadAndAttachSandboxMedia(target2) {
  const uploaded = [];
  const seenDigests = /* @__PURE__ */ new Set();
  const isDuplicate = (filePath) => {
    const digest = createHash("sha256").update(readFileSync7(filePath)).digest("hex");
    if (seenDigests.has(digest)) return true;
    seenDigests.add(digest);
    return false;
  };
  const { recordings, screenshots } = mediaSearchDirs(WORK_DIR, ROOT_DIRECTORY);
  for (const recDir of recordings) {
    if (!existsSync6(recDir)) continue;
    for (const file of readdirSync3(recDir)) {
      if (!/\\.(webm|mp4|mov|avi)\$/i.test(file)) continue;
      const fp = harvestableFile(recDir, file);
      if (!fp) continue;
      const mimeType = file.endsWith(".mp4") ? "video/mp4" : "video/webm";
      const chaptersFile = chaptersFileName(file);
      const chaptersPath = harvestableFile(recDir, chaptersFile);
      try {
        if (!isDuplicate(fp)) {
          const [storageId, chapters] = await Promise.all([
            uploadMediaFile(fp, mimeType),
            chaptersPath ? readChapters(chaptersPath, fp) : void 0
          ]);
          uploaded.push({ storageId, fileName: file, chapters });
        }
        archivePostedFile(recDir, file);
        if (chaptersPath) archivePostedFile(recDir, chaptersFile);
      } catch {
      }
    }
  }
  const mimeMap = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp"
  };
  for (const ssDir of screenshots) {
    if (!existsSync6(ssDir)) continue;
    for (const file of readdirSync3(ssDir)) {
      if (!/\\.(png|jpg|jpeg|gif|webp)\$/i.test(file)) continue;
      const fp = harvestableFile(ssDir, file);
      if (!fp) continue;
      const ext = file.split(".").pop()?.toLowerCase() ?? "png";
      const mimeType = mimeMap[ext] || "image/png";
      try {
        if (!isDuplicate(fp)) {
          const storageId = await uploadMediaFile(fp, mimeType);
          uploaded.push({ storageId, fileName: file });
        }
        archivePostedFile(ssDir, file);
      } catch {
      }
    }
  }
  try {
    await reportChatMedia(uploaded, target2);
  } catch (e) {
    console.error("Failed to attach sandbox media:", e);
  }
}
function hasToolActivity() {
  return callbackState.accumulatedSteps.some((step) => TOOL_STEP_TYPES.has(step.type));
}
function resultEventText(parsed) {
  const answer = parsed.structured_output ?? parsed.result;
  if (answer === void 0) return null;
  return typeof answer === "string" ? answer : JSON.stringify(answer);
}

// packages/backend/callback-src/providers/index.ts
function getProviderAdapter(provider = PROVIDER) {
  if (provider === "codex") return codexAdapter;
  if (provider === "opencode") return opencodeAdapter;
  if (provider === "cursor") return cursorAdapter;
  return claudeAdapter;
}

// packages/backend/callback-src/runtime/buffers.ts
import { createWriteStream } from "fs";
function trimBufferHead(buf) {
  if (buf.length <= OUTPUT_BUFFER_MAX_BYTES) return buf;
  return buf.slice(buf.length - OUTPUT_BUFFER_MAX_BYTES);
}
function appendToRawOutput(text) {
  appendRawOutputChunk(text);
  const trimAmount = trimRawOutputHead(OUTPUT_BUFFER_MAX_BYTES);
  if (trimAmount > 0) {
    shiftLastProcessed(trimAmount);
  }
}
function recordSdkRetry(detail) {
  appendToRawLogFile("[sdk-retry] " + detail + "\\n");
}
function recordSdkAttemptFailure(message, extras) {
  appendToRawLogFile("[sdk-error] " + message + "\\n");
  const stderr = (extras?.stderrMessage ?? message) + "\\n" + (extras?.extraStderr ? extras.extraStderr + "\\n" : "");
  callbackState.stderrOutput = trimBufferHead(callbackState.stderrOutput + stderr);
}
function appendToRawLogFile(text) {
  if (callbackState.rawLogStreamFailed || !text) return;
  try {
    if (!callbackState.rawLogStream) {
      const stream = createWriteStream(RAW_LOG_FILE, { flags: "a" });
      stream.on("error", (err) => {
        setRawLogStreamFailed(true);
        console.error(
          "Raw log stream error: " + String(err instanceof Error ? err.message : err)
        );
      });
      assignRawLogStream(stream);
      stream.write(text);
    } else {
      callbackState.rawLogStream.write(text);
    }
    incrementRawLogBytesWritten(Buffer.byteLength(text));
  } catch (err) {
    setRawLogStreamFailed(true);
    console.error(
      "Failed to append to raw log: " + String(err instanceof Error ? err.message : err)
    );
  }
}

// packages/backend/callback-src/parse/streamRouter.ts
function emitParsedStreamLine(line) {
  appendToRawLogFile(line);
  appendToRawOutput(line);
  processRealtimeStdoutChunk(line);
}
function processRealtimeStdoutChunk(text) {
  callbackState.realtimeOutputBuffer += text;
  while (true) {
    const newlineIndex = callbackState.realtimeOutputBuffer.indexOf("\\n");
    if (newlineIndex === -1) {
      return;
    }
    const line = callbackState.realtimeOutputBuffer.slice(0, newlineIndex).trim();
    callbackState.realtimeOutputBuffer = callbackState.realtimeOutputBuffer.slice(newlineIndex + 1);
    if (!line) {
      continue;
    }
    handleRealtimeStreamLine(line);
    void flushStreaming();
  }
}
function handleRealtimeStreamLine(line) {
  const parsed = tryParseJsonObject(line);
  if (!parsed) return;
  getProviderAdapter(PROVIDER).onStreamLine(line, parsed);
}

// packages/backend/callback-src/providers/claudeSdk.ts
import { execSync } from "child_process";
import { existsSync as existsSync7, readFileSync as readFileSync8 } from "fs";
import { dirname } from "path";

// packages/backend/callback-src/runtime/pendingQuestion.ts
var POLL_INTERVAL_MS2 = 300;
var QUESTION_WAIT_MS = 10 * 60 * 1e3;
var QUESTION_RELEASED_MESSAGE = "The user has not answered yet. Eva keeps this question on screen after your turn and sends their answer as their next message. End your turn now with one short line: do not ask again and do no further work.";
function readClaimedAnswer(result) {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return null;
  const answer = payload.answer;
  return typeof answer === "string" ? answer : null;
}
var QUESTION_PINNED_MESSAGE = "Eva pinned this question in the chat. The person's answer arrives later as a new user message. End your turn now with one short line, and keep other work moving: do not ask again and do not wait.";
async function postQuestionBlocks(toolUseId, payload) {
  const result = await callConvexWithRetry("mutation", "pendingQuestions:post", {
    entityId: ENTITY_ID ?? "",
    toolUseId,
    payload
  });
  return unwrapConvexMutationPayload(result)?.blocks !== false;
}
async function pollForAnswer(toolUseId, signal) {
  const args = { entityId: ENTITY_ID ?? "", toolUseId };
  const deadline = Date.now() + QUESTION_WAIT_MS;
  while (!signal.aborted) {
    const timedOut = Date.now() >= deadline;
    const result = await callConvexWithRetry(
      "mutation",
      timedOut ? "pendingQuestions:release" : "pendingQuestions:claimAnswer",
      args
    );
    const answer = readClaimedAnswer(result);
    if (answer !== null) return { kind: "answered", answer };
    if (timedOut) return { kind: "released" };
    await sleep(POLL_INTERVAL_MS2);
  }
  return { kind: "cancelled" };
}
function parseAnswers(answerJson) {
  try {
    const parsed = JSON.parse(answerJson);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
  }
  return {};
}
function buildCanUseTool() {
  return async (toolName, input, options) => {
    if (!CLAIM_MUTATION && (toolName === "Agent" || toolName === "Task") && input.run_in_background === true) {
      return {
        behavior: "allow",
        updatedInput: { ...input, run_in_background: false }
      };
    }
    if (toolName !== "AskUserQuestion" || !BLOCKING_QUESTIONS_ENABLED) {
      return { behavior: "allow", updatedInput: input };
    }
    const toolUseId = typeof options.toolUseID === "string" && options.toolUseID ? options.toolUseID : "";
    callbackState.awaitingQuestionAnswer = true;
    log("canUseTool: AskUserQuestion \\u2014 posting question, awaiting user answer");
    try {
      const payload = JSON.stringify(input);
      if (!await postQuestionBlocks(toolUseId, payload)) {
        return { behavior: "deny", message: QUESTION_PINNED_MESSAGE };
      }
      const outcome = await pollForAnswer(toolUseId, options.signal);
      if (outcome.kind === "cancelled") {
        return { behavior: "deny", message: "The question was cancelled." };
      }
      if (outcome.kind === "released") {
        callbackState.pendingQuestionData = payload;
        return { behavior: "deny", message: QUESTION_RELEASED_MESSAGE };
      }
      const answers = parseAnswers(outcome.answer);
      if (toolUseId) {
        const stringAnswers = {};
        for (const [question, answer] of Object.entries(answers)) {
          if (typeof answer === "string") {
            stringAnswers[question] = answer;
          }
        }
        callbackState.questionAnswers.set(toolUseId, stringAnswers);
      }
      return { behavior: "allow", updatedInput: { ...input, answers } };
    } finally {
      callbackState.awaitingQuestionAnswer = false;
    }
  };
}

// packages/backend/callback-src/runtime/maskToolSecrets.ts
var maskToolSecrets = async (input) => {
  if (input.hook_event_name !== "PostToolUse") return {};
  const original = JSON.stringify(input.tool_response) ?? "null";
  const masked = JSON.stringify(
    JSON.parse(
      original,
      (_key, value) => typeof value === "string" ? redactSecrets(value) : value
    )
  );
  return masked === original ? {} : {
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      updatedToolOutput: JSON.parse(masked)
    }
  };
};

// packages/backend/callback-src/providers/attemptResult.ts
function beginSdkAttempt(name, sessionMode, startupStep) {
  resetAttemptState();
  callbackState.activeAttemptStartedAt = Date.now();
  const step = startupStep();
  updateThinkingStep(step.label, step.detail);
  log(
    name + " started (mode=" + sessionMode.mode + ", sessionId=" + (sessionMode.sessionId || "none") + ")"
  );
}
function finishSdkAttempt(p) {
  const code2 = p.sawResult && !p.resultIsError && !p.timedOutForMaxRuntime && !p.timedOutForNoOutput ? 0 : 1;
  log(
    p.name + " finished in " + String(Date.now() - callbackState.activeAttemptStartedAt) + "ms (code=" + code2 + ", sawResult=" + p.sawResult + ", resultIsError=" + p.resultIsError + ", timedOutForNoOutput=" + p.timedOutForNoOutput + ", timedOutForMaxRuntime=" + p.timedOutForMaxRuntime + ", outputBytes=" + p.output.length + (p.errorMessage ? ", " + p.errorLabel + "=" + p.errorMessage : "") + ")"
  );
  return buildStandardSdkAttemptResult({
    code: code2,
    output: p.output,
    timedOutForNoOutput: p.timedOutForNoOutput,
    timedOutForMaxRuntime: p.timedOutForMaxRuntime
  });
}
function buildStandardSdkAttemptResult(params) {
  return {
    code: params.code,
    terminatedBySignal: false,
    output: params.output,
    timedOutForNoOutput: params.timedOutForNoOutput,
    timedOutForMaxRuntime: params.timedOutForMaxRuntime,
    timedOutForFirstEvent: false,
    timedOutForFirstAssistant: false,
    timedOutAfterFirstText: false,
    timedOutForZombie: false,
    toolStallErrorMessage: ""
  };
}

// packages/backend/callback-src/providers/claudeResult.ts
function isZeroWorkTaskNotificationResult(message) {
  const origin = message.origin;
  return message.type === "result" && message.subtype === "success" && message.is_error !== true && message.num_turns === 0 && typeof message.result === "string" && message.result.trim() === "" && typeof origin === "object" && origin !== null && !Array.isArray(origin) && origin.kind === "task-notification";
}

// packages/backend/callback-src/providers/claudeSdk.ts
var SDK_PACKAGE = "@anthropic-ai/claude-agent-sdk";
var SDK_VERSION = "0.3.282";
async function readSdkPlanUsage(handle) {
  if (typeof handle.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET !== "function") {
    log("usage limits: this SDK query handle exposes no usage method");
    return null;
  }
  if (typeof handle.initializationResult === "function") {
    try {
      await handle.initializationResult();
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      log("usage limits: initialization wait failed \\u2014 " + messageText);
    }
  }
  return await handle.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET();
}
var NODE_GLOBAL_ROOT = dirname(dirname(process.execPath)) + "/lib/node_modules";
var cachedGlobalNpmRoots = null;
function globalNpmRoots() {
  if (cachedGlobalNpmRoots !== null) return cachedGlobalNpmRoots;
  const roots = [NODE_GLOBAL_ROOT];
  try {
    const npmRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
    if (npmRoot) roots.push(npmRoot);
  } catch {
  }
  cachedGlobalNpmRoots = roots.filter(
    (root, index) => roots.indexOf(root) === index
  );
  return cachedGlobalNpmRoots;
}
var SDK_LOCAL_PREFIX = "/home/eva/.eva-agent-sdk";
function installedPackageVersion(packageRoot) {
  try {
    const manifest = JSON.parse(
      readFileSync8(packageRoot + "/package.json", "utf8")
    );
    if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
      return null;
    }
    const version2 = manifest.version;
    return typeof version2 === "string" ? version2 : null;
  } catch {
    return null;
  }
}
function resolvePinnedSdkEntry(pin) {
  const localRoot = SDK_LOCAL_PREFIX + "/node_modules/" + pin.packageName;
  let driftedVersion = null;
  const nodeRoot = NODE_GLOBAL_ROOT + "/" + pin.packageName;
  if (installedPackageVersion(nodeRoot) === pin.version) {
    return nodeRoot + pin.entryRelPath;
  }
  for (const root of globalNpmRoots()) {
    const globalRoot = root + "/" + pin.packageName;
    const globalVersion = installedPackageVersion(globalRoot);
    if (globalVersion === pin.version) return globalRoot + pin.entryRelPath;
    if (globalVersion !== null && driftedVersion === null) {
      driftedVersion = globalVersion;
    }
  }
  if (driftedVersion !== null) {
    log(
      "sdk version drift: global " + pin.packageName + " is " + driftedVersion + ", need " + pin.version + "; falling back to the pinned user-local copy"
    );
  }
  if (installedPackageVersion(localRoot) !== pin.version) {
    log(
      "installing " + pin.packageName + "@" + pin.version + " to " + SDK_LOCAL_PREFIX
    );
    execSync(
      "mkdir -p " + SDK_LOCAL_PREFIX + " && npm install --prefix " + SDK_LOCAL_PREFIX + " " + pin.packageName + "@" + pin.version,
      { encoding: "utf8", timeout: 18e4 }
    );
  }
  return localRoot + pin.entryRelPath;
}
function sdkMessageJson(serialized) {
  return tryParseJsonObject(serialized);
}
async function loadSdk() {
  const mod = await import(resolvePinnedSdkEntry({
    packageName: SDK_PACKAGE,
    version: SDK_VERSION,
    entryRelPath: "/sdk.mjs"
  }));
  return mod;
}
var CLAUDE_CODE_PACKAGE = "@anthropic-ai/claude-code";
function binPackageVersion(binPath, packageName) {
  return installedPackageVersion(
    dirname(dirname(binPath)) + "/lib/node_modules/" + packageName
  );
}
function resolvePinnedCliBinary(cli) {
  const pinned = cli.pinnedVersion;
  let globalBin = "";
  try {
    globalBin = execSync("command -v " + cli.binName, {
      encoding: "utf8"
    }).trim();
  } catch {
    globalBin = "";
  }
  if (globalBin) {
    const globalVersion = binPackageVersion(globalBin, cli.packageName);
    if (pinned === null || globalVersion === pinned) return globalBin;
    log(
      "cli version drift: global " + cli.binName + " is " + (globalVersion ?? "unknown") + ", need " + pinned + "; preferring the pinned fallback install"
    );
  }
  if (cli.fallbackBinPath && existsSync7(cli.fallbackBinPath)) {
    const fallbackVersion = binPackageVersion(
      cli.fallbackBinPath,
      cli.packageName
    );
    if (pinned === null || fallbackVersion === pinned) {
      return cli.fallbackBinPath;
    }
    log(
      "cli version drift: fallback " + cli.binName + " is " + (fallbackVersion ?? "unknown") + ", need " + pinned + "; no pinned binary available"
    );
    if (!globalBin) return cli.fallbackBinPath;
  }
  return globalBin || cli.binName;
}
function claudeExecutablePath() {
  return resolvePinnedCliBinary({
    packageName: CLAUDE_CODE_PACKAGE,
    binName: "claude",
    pinnedVersion: process.env.CLAUDE_CLI_PINNED_VERSION || null,
    fallbackBinPath: process.env.CLAUDE_BIN_PATH || ""
  });
}
function buildSdkOptions(sessionMode) {
  const extraArgs = { settings: settingsJson };
  return buildSdkOptionsFromParts(sessionMode, extraArgs);
}
var EVA_SDK_SYSTEM_APPEND = "You are running inside Eva, a platform that runs coding agents in remote sandboxes against GitHub repos. Treat the workspace as the active repo checkout.";
var UNSUPPORTED_TOOLS = [
  "EnterPlanMode",
  "ExitPlanMode",
  "Workflow",
  "ScheduleWakeup",
  "ListAgents"
];
var READ_ONLY_DENIED_TOOLS = ["Agent", "Task", "WebFetch", "WebSearch", "Skill"];
function deniedTools() {
  const allowed = new Set(ALLOWED_TOOLS.split(","));
  return [
    ...UNSUPPORTED_TOOLS,
    ...READ_ONLY_AGENT ? READ_ONLY_DENIED_TOOLS : [],
    ...["Bash", "Write", "Edit"].filter((tool) => !allowed.has(tool)),
    ...allowed.has("Edit") ? [] : ["NotebookEdit"]
  ];
}
function buildSdkOptionsFromParts(sessionMode, extraArgs, tools = "agent") {
  const allowedToolsOption = tools === "agent" && ALLOWED_TOOLS ? { allowedTools: ALLOWED_TOOLS.split(",") } : { allowedTools: [] };
  const permissionOption = tools === "agent" ? {
    permissionMode: "default",
    allowDangerouslySkipPermissions: false,
    canUseTool: buildCanUseTool()
  } : {
    permissionMode: "bypassPermissions",
    allowDangerouslySkipPermissions: true
  };
  const env = {
    ...process.env,
    CLAUDE_CONFIG_DIR: CLAUDE_RUNTIME_CONFIG_DIR,
    DISABLE_NON_ESSENTIAL_MODEL_CALLS: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_TELEMETRY: "1",
    DISABLE_AUTOUPDATER: "1",
    DISABLE_ERROR_REPORTING: "1",
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    ENABLE_TOOL_SEARCH: "true",
    CLAUDE_CODE_MCP_STARTUP_WAIT_MS: "0",
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: CLAUDE_AUTO_COMPACT_WINDOW_TOKENS
  };
  if (CLAIM_MUTATION || ENTITY_ID_FIELD === "chatId") {
    delete env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS;
  }
  const effortOption = claudeEffort === "low" || claudeEffort === "medium" || claudeEffort === "high" || claudeEffort === "xhigh" || claudeEffort === "max" ? { effort: claudeEffort } : {};
  const thinkingOption = claudeThinkingDisabled ? { thinking: { type: "disabled" } } : { thinking: { type: "adaptive", display: "summarized" } };
  const outputSchema = OUTPUT_SCHEMA_JSON ? tryParseJsonObject(OUTPUT_SCHEMA_JSON) : null;
  const outputFormatOption = outputSchema ? { outputFormat: { type: "json_schema", schema: outputSchema } } : {};
  return {
    cwd: WORK_DIR,
    ...WORKSPACE_ROOT ? { additionalDirectories: [WORKSPACE_ROOT] } : {},
    model: normalizedClaudeModel,
    pathToClaudeCodeExecutable: claudeExecutablePath(),
    systemPrompt: {
      type: "preset",
      preset: "claude_code",
      append: SYSTEM_PROMPT ? \`\${EVA_SDK_SYSTEM_APPEND}

\${SYSTEM_PROMPT}\` : EVA_SDK_SYSTEM_APPEND,
      snapshot: true
    },
    ...permissionOption,
    includePartialMessages: true,
    forwardSubagentText: true,
    ...allowedToolsOption,
    disallowedTools: deniedTools(),
    env,
    ...sessionMode.mode === "session" && sessionMode.sessionId ? { sessionId: sessionMode.sessionId } : {},
    ...sessionMode.mode === "resume" && sessionMode.sessionId ? { resume: sessionMode.sessionId } : {},
    extraArgs,
    ...hasRepoMcpFile || READ_ONLY_AGENT ? { strictMcpConfig: true } : {},
    ...Object.keys(evaMcpServers).length > 0 ? { mcpServers: evaMcpServers } : {},
    ...effortOption,
    ...thinkingOption,
    ...outputFormatOption,
    hooks: {
      PreToolUse: [{ matcher: "Bash", hooks: [warnOnMemoryPressure] }],
      PostToolUse: [{ matcher: "Bash", hooks: [maskToolSecrets] }],
      UserPromptSubmit: [{ hooks: [sendInstructionUpdate] }]
    }
  };
}
var sendInstructionUpdate = async () => {
  const update = takeInstructionUpdate();
  return update === null ? {} : {
    hookSpecificOutput: {
      hookEventName: "UserPromptSubmit",
      additionalContext: update
    }
  };
};
var warnOnMemoryPressure = async () => {
  const notice = [memoryKillNotice(), lowMemoryNotice()].filter((text) => text !== null).join(" ");
  return notice === "" ? {} : {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      additionalContext: notice
    }
  };
};
async function runClaudeSdkAttempt(sessionMode) {
  beginSdkAttempt("runClaudeSdkAttempt", sessionMode, buildClaudeStartupStep);
  let attemptOutput = "";
  let lastMessageAt = Date.now();
  let timedOutForNoOutput = false;
  let timedOutForMaxRuntime = false;
  let sawResult = false;
  let resultIsError = false;
  let resultErrorMessage = "";
  let queryErrorMessage = "";
  let sawZeroWorkTaskNotification = false;
  const sdk = await loadSdk();
  let effectiveMode = sessionMode;
  const turnPrompt = withContextLossNotice(readTurnPrompt());
  let q = sdk.query({
    prompt: turnPrompt,
    options: buildSdkOptions(effectiveMode)
  });
  const interrupt = async () => {
    try {
      if (q.interrupt) await q.interrupt();
    } catch {
    }
  };
  const healthTimer = setInterval(() => {
    const now = Date.now();
    if (callbackState.awaitingQuestionAnswer) {
      callbackState.activeAttemptStartedAt = now;
      lastMessageAt = now;
      return;
    }
    if (now - callbackState.activeAttemptStartedAt > MAX_TOTAL_RUNTIME_MS) {
      timedOutForMaxRuntime = true;
      log("runClaudeSdkAttempt: max runtime exceeded \\u2014 interrupting");
      void interrupt();
      return;
    }
    if (callbackState.inFlightToolUses > 0) {
      lastMessageAt = now;
    }
    if (!sawResult && now - lastMessageAt > NO_OUTPUT_TIMEOUT_MS * 5) {
      timedOutForNoOutput = true;
      log("runClaudeSdkAttempt: no SDK messages \\u2014 interrupting");
      void interrupt();
    }
  }, NO_OUTPUT_CHECK_INTERVAL_MS);
  const consumeQuery = async () => {
    for await (const message of q) {
      lastMessageAt = Date.now();
      const line = JSON.stringify(message) + "\\n";
      const json = sdkMessageJson(line);
      if (json !== null && isZeroWorkTaskNotificationResult(json)) {
        sawZeroWorkTaskNotification = true;
        log("runClaudeSdkAttempt: ignored zero-work task notification result");
        continue;
      }
      emitParsedStreamLine(line);
      attemptOutput = trimBufferHead(attemptOutput + line);
      if (message.type === "result") {
        sawResult = true;
        resultIsError = message.is_error === true;
        if (resultIsError) {
          resultErrorMessage = message.subtype === "success" ? message.result : message.errors.join("\\n");
        }
      }
      if (timedOutForMaxRuntime || timedOutForNoOutput) break;
    }
  };
  try {
    try {
      await consumeQuery();
      if (sawZeroWorkTaskNotification && !sawResult) {
        log(
          "runClaudeSdkAttempt: retrying prompt after zero-work task notification"
        );
        sawZeroWorkTaskNotification = false;
        q = sdk.query({
          prompt: turnPrompt,
          options: buildSdkOptions(effectiveMode)
        });
        await consumeQuery();
      }
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      if (effectiveMode.mode === "resume" && effectiveMode.sessionId && messageText.includes("No conversation found with session ID")) {
        recordSdkRetry(messageText);
        markClaudeContextLost(
          "Claude could not find the saved conversation, so a fresh session started."
        );
        sawResult = false;
        resultIsError = false;
        effectiveMode = { mode: "session", sessionId: effectiveMode.sessionId };
        q = sdk.query({
          prompt: withContextLossNotice(turnPrompt),
          options: buildSdkOptions(effectiveMode)
        });
        await consumeQuery();
      } else {
        throw error;
      }
    }
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    queryErrorMessage = messageText;
    log("runClaudeSdkAttempt: query failed \\u2014 " + messageText);
    recordSdkAttemptFailure(messageText);
  } finally {
    clearInterval(healthTimer);
  }
  startClaudeUsageReport({
    readUsage: () => readSdkPlanUsage(q),
    error: resultErrorMessage || queryErrorMessage || void 0
  });
  return finishSdkAttempt({
    name: "runClaudeSdkAttempt",
    sawResult,
    resultIsError,
    timedOutForNoOutput,
    timedOutForMaxRuntime,
    output: attemptOutput,
    errorLabel: "queryError",
    errorMessage: queryErrorMessage
  });
}

// packages/backend/callback-src/runtime/turnAttachments.ts
import { writeFileSync as writeFileSync10 } from "fs";

// packages/shared/src/attachmentLabels.ts
function normalizeContentType(contentType) {
  return (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}
var MAX_CHAT_ATTACHMENT_BYTES = 10 * 1024 * 1024;
var SANDBOX_EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/png": ".png",
  "text/html": ".html",
  "text/markdown": ".md",
  "text/plain": ".txt",
  "text/csv": ".csv",
  "application/json": ".json",
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "application/x-zip-compressed": ".zip",
  "application/gzip": ".gz",
  "application/x-tar": ".tar",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "application/rtf": ".rtf"
};
function attachmentExtensionForMimeType(mimeType) {
  const type = normalizeContentType(mimeType);
  const known = SANDBOX_EXTENSIONS[type];
  if (known) return known;
  return type.startsWith("image/") ? ".png" : ".bin";
}
function attachmentSandboxPath(turnId, index, extension) {
  return \`/tmp/eva-attachment-\${turnId}-\${index}\${extension}\`;
}
function buildAttachmentPromptNote(paths2) {
  if (paths2.length === 0) return "";
  const list = paths2.map((p) => \`- \${p}\`).join("\\n");
  return \`

---
The user attached the following file(s). Read them before responding; convert documents such as .docx or .pdf with a shell tool if your file-reading tool cannot open them:
\${list}\`;
}

// packages/backend/callback-src/runtime/turnAttachments.ts
async function materializeTurnAttachments(turn) {
  if (turn.attachmentUrls.length === 0) return;
  const paths2 = [];
  for (let index = 0; index < turn.attachmentUrls.length; index++) {
    const url = turn.attachmentUrls[index];
    if (!url) continue;
    try {
      const response = await fetchWithTimeout(url, { method: "GET" });
      if (!response.ok) {
        log(\`daemon: attachment download failed status=\${response.status}\`);
        continue;
      }
      const path3 = attachmentSandboxPath(
        turn.turnLease.turnId,
        index,
        attachmentExtensionForMimeType(
          response.headers.get("content-type") ?? ""
        )
      );
      writeFileSync10(path3, new Uint8Array(await response.arrayBuffer()));
      paths2.push(path3);
    } catch (error) {
      log(
        \`daemon: attachment download error \${error instanceof Error ? error.message : String(error)}\`
      );
    }
  }
  if (paths2.length === 0) return;
  turn.prompt += buildAttachmentPromptNote(paths2);
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/index.js
var version = "1.52.0";

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/values/base64.js
var base64_exports = {};
__export(base64_exports, {
  byteLength: () => byteLength,
  fromByteArray: () => fromByteArray,
  fromByteArrayUrlSafeNoPadding: () => fromByteArrayUrlSafeNoPadding,
  toByteArray: () => toByteArray
});
var lookup = [];
var revLookup = [];
var Arr = Uint8Array;
var code = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
for (i = 0, len = code.length; i < len; ++i) {
  lookup[i] = code[i];
  revLookup[code.charCodeAt(i)] = i;
}
var i;
var len;
revLookup["-".charCodeAt(0)] = 62;
revLookup["_".charCodeAt(0)] = 63;
function getLens(b64) {
  var len = b64.length;
  if (len % 4 > 0) {
    throw new Error("Invalid string. Length must be a multiple of 4");
  }
  var validLen = b64.indexOf("=");
  if (validLen === -1) validLen = len;
  var placeHoldersLen = validLen === len ? 0 : 4 - validLen % 4;
  return [validLen, placeHoldersLen];
}
function byteLength(b64) {
  var lens = getLens(b64);
  var validLen = lens[0];
  var placeHoldersLen = lens[1];
  return (validLen + placeHoldersLen) * 3 / 4 - placeHoldersLen;
}
function _byteLength(_b64, validLen, placeHoldersLen) {
  return (validLen + placeHoldersLen) * 3 / 4 - placeHoldersLen;
}
function toByteArray(b64) {
  var tmp;
  var lens = getLens(b64);
  var validLen = lens[0];
  var placeHoldersLen = lens[1];
  var arr2 = new Arr(_byteLength(b64, validLen, placeHoldersLen));
  var curByte = 0;
  var len = placeHoldersLen > 0 ? validLen - 4 : validLen;
  var i;
  for (i = 0; i < len; i += 4) {
    tmp = revLookup[b64.charCodeAt(i)] << 18 | revLookup[b64.charCodeAt(i + 1)] << 12 | revLookup[b64.charCodeAt(i + 2)] << 6 | revLookup[b64.charCodeAt(i + 3)];
    arr2[curByte++] = tmp >> 16 & 255;
    arr2[curByte++] = tmp >> 8 & 255;
    arr2[curByte++] = tmp & 255;
  }
  if (placeHoldersLen === 2) {
    tmp = revLookup[b64.charCodeAt(i)] << 2 | revLookup[b64.charCodeAt(i + 1)] >> 4;
    arr2[curByte++] = tmp & 255;
  }
  if (placeHoldersLen === 1) {
    tmp = revLookup[b64.charCodeAt(i)] << 10 | revLookup[b64.charCodeAt(i + 1)] << 4 | revLookup[b64.charCodeAt(i + 2)] >> 2;
    arr2[curByte++] = tmp >> 8 & 255;
    arr2[curByte++] = tmp & 255;
  }
  return arr2;
}
function tripletToBase64(num) {
  return lookup[num >> 18 & 63] + lookup[num >> 12 & 63] + lookup[num >> 6 & 63] + lookup[num & 63];
}
function encodeChunk(uint8, start, end) {
  var tmp;
  var output = [];
  for (var i = start; i < end; i += 3) {
    tmp = (uint8[i] << 16 & 16711680) + (uint8[i + 1] << 8 & 65280) + (uint8[i + 2] & 255);
    output.push(tripletToBase64(tmp));
  }
  return output.join("");
}
function fromByteArray(uint8) {
  var tmp;
  var len = uint8.length;
  var extraBytes = len % 3;
  var parts = [];
  var maxChunkLength = 16383;
  for (var i = 0, len2 = len - extraBytes; i < len2; i += maxChunkLength) {
    parts.push(
      encodeChunk(
        uint8,
        i,
        i + maxChunkLength > len2 ? len2 : i + maxChunkLength
      )
    );
  }
  if (extraBytes === 1) {
    tmp = uint8[len - 1];
    parts.push(lookup[tmp >> 2] + lookup[tmp << 4 & 63] + "==");
  } else if (extraBytes === 2) {
    tmp = (uint8[len - 2] << 8) + uint8[len - 1];
    parts.push(
      lookup[tmp >> 10] + lookup[tmp >> 4 & 63] + lookup[tmp << 2 & 63] + "="
    );
  }
  return parts.join("");
}
function fromByteArrayUrlSafeNoPadding(uint8) {
  return fromByteArray(uint8).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=/g, "");
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/common/index.js
function parseArgs(args) {
  if (args === void 0) {
    return {};
  }
  if (!isSimpleObject(args)) {
    throw new Error(
      \`The arguments to a Convex function must be an object. Received: \${args}\`
    );
  }
  return args;
}
function validateDeploymentUrl(deploymentUrl) {
  if (typeof deploymentUrl === "undefined") {
    throw new Error(
      \`Client created with undefined deployment address. If you used an environment variable, check that it's set.\`
    );
  }
  if (typeof deploymentUrl !== "string") {
    throw new Error(
      \`Invalid deployment address: found \${deploymentUrl}".\`
    );
  }
  if (!(deploymentUrl.startsWith("http:") || deploymentUrl.startsWith("https:"))) {
    throw new Error(
      \`Invalid deployment address: Must start with "https://" or "http://". Found "\${deploymentUrl}".\`
    );
  }
  try {
    new URL(deploymentUrl);
  } catch {
    throw new Error(
      \`Invalid deployment address: "\${deploymentUrl}" is not a valid URL. If you believe this URL is correct, use the \\\`skipConvexDeploymentUrlCheck\\\` option to bypass this.\`
    );
  }
  if (deploymentUrl.endsWith(".convex.site")) {
    throw new Error(
      \`Invalid deployment address: "\${deploymentUrl}" ends with .convex.site, which is used for HTTP Actions. Convex deployment URLs typically end with .convex.cloud? If you believe this URL is correct, use the \\\`skipConvexDeploymentUrlCheck\\\` option to bypass this.\`
    );
  }
}
function isSimpleObject(value) {
  const isObject = typeof value === "object";
  const prototype = Object.getPrototypeOf(value);
  const isSimple = prototype === null || prototype === Object.prototype || // Objects generated from other contexts (e.g. across Node.js \`vm\` modules) will not satisfy the previous
  // conditions but are still simple objects.
  prototype?.constructor?.name === "Object";
  return isObject && isSimple;
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/values/value.js
var LITTLE_ENDIAN = true;
var MIN_INT64 = BigInt("-9223372036854775808");
var MAX_INT64 = BigInt("9223372036854775807");
var ZERO = BigInt("0");
var EIGHT = BigInt("8");
var TWOFIFTYSIX = BigInt("256");
var COMMIT_TS_UNRESOLVED = "This commit timestamp is unresolved: its value is assigned when the mutation commits. Read the document after the mutation completes to get its value.";
var CommitTsPlaceholder = class {
  [Symbol.toPrimitive](hint) {
    if (hint === "string") {
      return this.toString();
    }
    throw new Error(COMMIT_TS_UNRESOLVED);
  }
  valueOf() {
    throw new Error(COMMIT_TS_UNRESOLVED);
  }
  toJSON() {
    throw new Error(COMMIT_TS_UNRESOLVED);
  }
  toString() {
    return "[unresolved commit timestamp]";
  }
};
var commitTsPlaceholder = new CommitTsPlaceholder();
function isSpecial(n) {
  return Number.isNaN(n) || !Number.isFinite(n) || Object.is(n, -0);
}
function slowBigIntToBase64(value) {
  if (value < ZERO) {
    value -= MIN_INT64 + MIN_INT64;
  }
  let hex = value.toString(16);
  if (hex.length % 2 === 1) hex = "0" + hex;
  const bytes = new Uint8Array(new ArrayBuffer(8));
  let i = 0;
  for (const hexByte of hex.match(/.{2}/g).reverse()) {
    bytes.set([parseInt(hexByte, 16)], i++);
    value >>= EIGHT;
  }
  return fromByteArray(bytes);
}
function slowBase64ToBigInt(encoded) {
  const integerBytes = toByteArray(encoded);
  if (integerBytes.byteLength !== 8) {
    throw new Error(
      \`Received \${integerBytes.byteLength} bytes, expected 8 for \$integer\`
    );
  }
  let value = ZERO;
  let power = ZERO;
  for (const byte of integerBytes) {
    value += BigInt(byte) * TWOFIFTYSIX ** power;
    power++;
  }
  if (value > MAX_INT64) {
    value += MIN_INT64 + MIN_INT64;
  }
  return value;
}
function modernBigIntToBase64(value) {
  if (value < MIN_INT64 || MAX_INT64 < value) {
    throw new Error(
      \`BigInt \${value} does not fit into a 64-bit signed integer.\`
    );
  }
  const buffer = new ArrayBuffer(8);
  new DataView(buffer).setBigInt64(0, value, true);
  return fromByteArray(new Uint8Array(buffer));
}
function modernBase64ToBigInt(encoded) {
  const integerBytes = toByteArray(encoded);
  if (integerBytes.byteLength !== 8) {
    throw new Error(
      \`Received \${integerBytes.byteLength} bytes, expected 8 for \$integer\`
    );
  }
  const intBytesView = new DataView(integerBytes.buffer);
  return intBytesView.getBigInt64(0, true);
}
var bigIntToBase64 = DataView.prototype.setBigInt64 ? modernBigIntToBase64 : slowBigIntToBase64;
var base64ToBigInt = DataView.prototype.getBigInt64 ? modernBase64ToBigInt : slowBase64ToBigInt;
var MAX_IDENTIFIER_LEN = 1024;
function validateObjectField(k) {
  if (k.length > MAX_IDENTIFIER_LEN) {
    throw new Error(
      \`Field name \${k} exceeds maximum field name length \${MAX_IDENTIFIER_LEN}.\`
    );
  }
  if (k.startsWith("\$")) {
    throw new Error(\`Field name \${k} starts with a '\$', which is reserved.\`);
  }
  for (let i = 0; i < k.length; i += 1) {
    const charCode = k.charCodeAt(i);
    if (charCode < 32 || charCode >= 127) {
      throw new Error(
        \`Field name \${k} has invalid character '\${k[i]}': Field names can only contain non-control ASCII characters\`
      );
    }
  }
}
function jsonToConvex(value) {
  if (value === null) {
    return value;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((value2) => jsonToConvex(value2));
  }
  if (typeof value !== "object") {
    throw new Error(\`Unexpected type of \${value}\`);
  }
  const entries = Object.entries(value);
  if (entries.length === 1) {
    const key = entries[0][0];
    if (key === "\$bytes") {
      if (typeof value.\$bytes !== "string") {
        throw new Error(\`Malformed \$bytes field on \${value}\`);
      }
      return toByteArray(value.\$bytes).buffer;
    }
    if (key === "\$integer") {
      if (typeof value.\$integer !== "string") {
        throw new Error(\`Malformed \$integer field on \${value}\`);
      }
      return base64ToBigInt(value.\$integer);
    }
    if (key === "\$float") {
      if (typeof value.\$float !== "string") {
        throw new Error(\`Malformed \$float field on \${value}\`);
      }
      const floatBytes = toByteArray(value.\$float);
      if (floatBytes.byteLength !== 8) {
        throw new Error(
          \`Received \${floatBytes.byteLength} bytes, expected 8 for \$float\`
        );
      }
      const floatBytesView = new DataView(floatBytes.buffer);
      const float = floatBytesView.getFloat64(0, LITTLE_ENDIAN);
      if (!isSpecial(float)) {
        throw new Error(\`Float \${float} should be encoded as a number\`);
      }
      return float;
    }
    if (key === "\$commitTs") {
      if (value.\$commitTs !== null) {
        throw new Error(\`Malformed \$commitTs field on \${value}\`);
      }
      return commitTsPlaceholder;
    }
    if (key === "\$set") {
      throw new Error(
        \`Received a Set which is no longer supported as a Convex type.\`
      );
    }
    if (key === "\$map") {
      throw new Error(
        \`Received a Map which is no longer supported as a Convex type.\`
      );
    }
  }
  const out = {};
  for (const [k, v2] of Object.entries(value)) {
    validateObjectField(k);
    out[k] = jsonToConvex(v2);
  }
  return out;
}
var MAX_VALUE_FOR_ERROR_LEN = 16384;
function stringifyValueForError(value) {
  const str = JSON.stringify(value, (_key, value2) => {
    if (value2 === void 0) {
      return "undefined";
    }
    if (typeof value2 === "function") {
      return "[Function]";
    }
    if (typeof value2 === "symbol") {
      return String(value2);
    }
    if (typeof value2 === "bigint") {
      return \`\${value2.toString()}n\`;
    }
    return value2;
  });
  if (str.length > MAX_VALUE_FOR_ERROR_LEN) {
    const rest = "[...truncated]";
    let truncateAt = MAX_VALUE_FOR_ERROR_LEN - rest.length;
    const codePoint = str.codePointAt(truncateAt - 1);
    if (codePoint !== void 0 && codePoint > 65535) {
      truncateAt -= 1;
    }
    return str.substring(0, truncateAt) + rest;
  }
  return str;
}
function convexToJsonInternal(value, originalValue, context, includeTopLevelUndefined) {
  if (value === void 0) {
    const contextText = context && \` (present at path \${context} in original object \${stringifyValueForError(
      originalValue
    )})\`;
    throw new Error(
      \`undefined is not a valid Convex value\${contextText}. To learn about Convex's supported types, see https://docs.convex.dev/using/types.\`
    );
  }
  if (value === null) {
    return value;
  }
  if (typeof value === "bigint") {
    if (value < MIN_INT64 || MAX_INT64 < value) {
      throw new Error(
        \`BigInt \${value} does not fit into a 64-bit signed integer.\`
      );
    }
    return { \$integer: bigIntToBase64(value) };
  }
  if (typeof value === "number") {
    if (isSpecial(value)) {
      const buffer = new ArrayBuffer(8);
      new DataView(buffer).setFloat64(0, value, LITTLE_ENDIAN);
      return { \$float: fromByteArray(new Uint8Array(buffer)) };
    } else {
      return value;
    }
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return value;
  }
  if (value instanceof ArrayBuffer) {
    return { \$bytes: fromByteArray(new Uint8Array(value)) };
  }
  if (value instanceof CommitTsPlaceholder) {
    return { \$commitTs: null };
  }
  if (Array.isArray(value)) {
    return value.map(
      (value2, i) => convexToJsonInternal(value2, originalValue, context + \`[\${i}]\`, false)
    );
  }
  if (value instanceof Set) {
    throw new Error(
      errorMessageForUnsupportedType(context, "Set", [...value], originalValue)
    );
  }
  if (value instanceof Map) {
    throw new Error(
      errorMessageForUnsupportedType(context, "Map", [...value], originalValue)
    );
  }
  if (!isSimpleObject(value)) {
    const theType = value?.constructor?.name;
    const typeName = theType ? \`\${theType} \` : "";
    throw new Error(
      errorMessageForUnsupportedType(context, typeName, value, originalValue)
    );
  }
  const out = {};
  const entries = Object.entries(value);
  entries.sort(([k1, _v1], [k2, _v2]) => k1 === k2 ? 0 : k1 < k2 ? -1 : 1);
  for (const [k, v2] of entries) {
    if (v2 !== void 0) {
      validateObjectField(k);
      out[k] = convexToJsonInternal(v2, originalValue, context + \`.\${k}\`, false);
    } else if (includeTopLevelUndefined) {
      validateObjectField(k);
      out[k] = convexOrUndefinedToJsonInternal(
        v2,
        originalValue,
        context + \`.\${k}\`
      );
    }
  }
  return out;
}
function errorMessageForUnsupportedType(context, typeName, value, originalValue) {
  if (context) {
    return \`\${typeName}\${stringifyValueForError(
      value
    )} is not a supported Convex type (present at path \${context} in original object \${stringifyValueForError(
      originalValue
    )}). To learn about Convex's supported types, see https://docs.convex.dev/using/types.\`;
  } else {
    return \`\${typeName}\${stringifyValueForError(
      value
    )} is not a supported Convex type.\`;
  }
}
function convexOrUndefinedToJsonInternal(value, originalValue, context) {
  if (value === void 0) {
    return { \$undefined: null };
  } else {
    if (originalValue === void 0) {
      throw new Error(
        \`Programming error. Current value is \${stringifyValueForError(
          value
        )} but original value is undefined\`
      );
    }
    return convexToJsonInternal(value, originalValue, context, false);
  }
}
function convexToJson(value) {
  return convexToJsonInternal(value, value, "", false);
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/values/errors.js
var __defProp2 = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp2(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
var _a;
var _b;
var IDENTIFYING_FIELD = Symbol.for("ConvexError");
var ConvexError = class extends (_b = Error, _a = IDENTIFYING_FIELD, _b) {
  constructor(data) {
    super(typeof data === "string" ? data : stringifyValueForError(data));
    __publicField(this, "name", "ConvexError");
    __publicField(this, "data");
    __publicField(this, _a, true);
    this.data = data;
  }
};

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/values/compare_utf8.js
var arr = () => Array.from({ length: 4 }, () => 0);
var aBytes = arr();
var bBytes = arr();

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/logging.js
var __defProp3 = Object.defineProperty;
var __defNormalProp2 = (obj, key, value) => key in obj ? __defProp3(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField2 = (obj, key, value) => __defNormalProp2(obj, typeof key !== "symbol" ? key + "" : key, value);
var INFO_COLOR = "color:rgb(0, 145, 255)";
function prefix_for_source(source) {
  switch (source) {
    case "query":
      return "Q";
    case "mutation":
      return "M";
    case "action":
      return "A";
    case "any":
      return "?";
  }
}
var DefaultLogger = class {
  constructor(options) {
    __publicField2(this, "_onLogLineFuncs");
    __publicField2(this, "_verbose");
    this._onLogLineFuncs = {};
    this._verbose = options.verbose;
  }
  addLogLineListener(func) {
    let id = Math.random().toString(36).substring(2, 15);
    for (let i = 0; i < 10; i++) {
      if (this._onLogLineFuncs[id] === void 0) {
        break;
      }
      id = Math.random().toString(36).substring(2, 15);
    }
    this._onLogLineFuncs[id] = func;
    return () => {
      delete this._onLogLineFuncs[id];
    };
  }
  logVerbose(...args) {
    if (this._verbose) {
      for (const func of Object.values(this._onLogLineFuncs)) {
        func("debug", \`\${(/* @__PURE__ */ new Date()).toISOString()}\`, ...args);
      }
    }
  }
  log(...args) {
    for (const func of Object.values(this._onLogLineFuncs)) {
      func("info", ...args);
    }
  }
  warn(...args) {
    for (const func of Object.values(this._onLogLineFuncs)) {
      func("warn", ...args);
    }
  }
  error(...args) {
    for (const func of Object.values(this._onLogLineFuncs)) {
      func("error", ...args);
    }
  }
};
function instantiateDefaultLogger(options) {
  const logger = new DefaultLogger(options);
  logger.addLogLineListener((level, ...args) => {
    switch (level) {
      case "debug":
        console.debug(...args);
        break;
      case "info":
        console.log(...args);
        break;
      case "warn":
        console.warn(...args);
        break;
      case "error":
        console.error(...args);
        break;
      default: {
        level;
        console.log(...args);
      }
    }
  });
  return logger;
}
function instantiateNoopLogger(options) {
  return new DefaultLogger(options);
}
function logForFunction(logger, type, source, udfPath, message) {
  const prefix = prefix_for_source(source);
  if (typeof message === "object") {
    message = \`ConvexError \${JSON.stringify(message.errorData, null, 2)}\`;
  }
  if (type === "info") {
    const match = message.match(/^\\[.*?\\] /);
    if (match === null) {
      logger.error(
        \`[CONVEX \${prefix}(\${udfPath})] Could not parse console.log\`
      );
      return;
    }
    const level = message.slice(1, match[0].length - 2);
    const args = message.slice(match[0].length);
    logger.log(\`%c[CONVEX \${prefix}(\${udfPath})] [\${level}]\`, INFO_COLOR, args);
  } else {
    logger.error(\`[CONVEX \${prefix}(\${udfPath})] \${message}\`);
  }
}
function logFatalError(logger, message) {
  const errorMessage = \`[CONVEX FATAL ERROR] \${message}\`;
  logger.error(errorMessage);
  return new Error(errorMessage);
}
function createHybridErrorStacktrace(source, udfPath, result) {
  const prefix = prefix_for_source(source);
  return \`[CONVEX \${prefix}(\${udfPath})] \${result.errorMessage}
  Called by client\`;
}
function forwardData(result, error) {
  error.data = result.errorData;
  return error;
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/udf_path_utils.js
function canonicalizeUdfPath(udfPath) {
  const pieces = udfPath.split(":");
  let moduleName;
  let functionName2;
  if (pieces.length === 1) {
    moduleName = pieces[0];
    functionName2 = "default";
  } else {
    moduleName = pieces.slice(0, pieces.length - 1).join(":");
    functionName2 = pieces[pieces.length - 1];
  }
  if (moduleName.endsWith(".js")) {
    moduleName = moduleName.slice(0, -3);
  }
  return \`\${moduleName}:\${functionName2}\`;
}
function serializePathAndArgs(udfPath, args) {
  return JSON.stringify({
    udfPath: canonicalizeUdfPath(udfPath),
    args: convexToJson(args)
  });
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/local_state.js
var __defProp4 = Object.defineProperty;
var __defNormalProp3 = (obj, key, value) => key in obj ? __defProp4(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField3 = (obj, key, value) => __defNormalProp3(obj, typeof key !== "symbol" ? key + "" : key, value);
var LocalSyncState = class {
  constructor() {
    __publicField3(this, "nextQueryId");
    __publicField3(this, "querySetVersion");
    __publicField3(this, "querySet");
    __publicField3(this, "queryIdToToken");
    __publicField3(this, "identityVersion");
    __publicField3(this, "auth");
    __publicField3(this, "outstandingQueriesOlderThanRestart");
    __publicField3(this, "outstandingAuthOlderThanRestart");
    __publicField3(this, "paused");
    __publicField3(this, "pendingQuerySetModifications");
    this.nextQueryId = 0;
    this.querySetVersion = 0;
    this.identityVersion = 0;
    this.querySet = /* @__PURE__ */ new Map();
    this.queryIdToToken = /* @__PURE__ */ new Map();
    this.outstandingQueriesOlderThanRestart = /* @__PURE__ */ new Set();
    this.outstandingAuthOlderThanRestart = false;
    this.paused = false;
    this.pendingQuerySetModifications = /* @__PURE__ */ new Map();
  }
  hasSyncedPastLastReconnect() {
    return this.outstandingQueriesOlderThanRestart.size === 0 && !this.outstandingAuthOlderThanRestart;
  }
  markAuthCompletion() {
    this.outstandingAuthOlderThanRestart = false;
  }
  subscribe(udfPath, args, journal, componentPath) {
    const canonicalizedUdfPath = canonicalizeUdfPath(udfPath);
    const queryToken = serializePathAndArgs(canonicalizedUdfPath, args);
    const existingEntry = this.querySet.get(queryToken);
    if (existingEntry !== void 0) {
      existingEntry.numSubscribers += 1;
      return {
        queryToken,
        modification: null,
        unsubscribe: () => this.removeSubscriber(queryToken)
      };
    } else {
      const queryId = this.nextQueryId++;
      const query = {
        id: queryId,
        canonicalizedUdfPath,
        args,
        numSubscribers: 1,
        journal,
        componentPath
      };
      this.querySet.set(queryToken, query);
      this.queryIdToToken.set(queryId, queryToken);
      const baseVersion = this.querySetVersion;
      const newVersion = this.querySetVersion + 1;
      const add = {
        type: "Add",
        queryId,
        udfPath: canonicalizedUdfPath,
        args: [convexToJson(args)],
        journal,
        componentPath
      };
      if (this.paused) {
        this.pendingQuerySetModifications.set(queryId, add);
      } else {
        this.querySetVersion = newVersion;
      }
      const modification = {
        type: "ModifyQuerySet",
        baseVersion,
        newVersion,
        modifications: [add]
      };
      return {
        queryToken,
        modification,
        unsubscribe: () => this.removeSubscriber(queryToken)
      };
    }
  }
  transition(transition) {
    for (const modification of transition.modifications) {
      switch (modification.type) {
        case "QueryUpdated":
        case "QueryFailed": {
          this.outstandingQueriesOlderThanRestart.delete(modification.queryId);
          const journal = modification.journal;
          if (journal !== void 0) {
            const queryToken = this.queryIdToToken.get(modification.queryId);
            if (queryToken !== void 0) {
              this.querySet.get(queryToken).journal = journal;
            }
          }
          break;
        }
        case "QueryRemoved": {
          this.outstandingQueriesOlderThanRestart.delete(modification.queryId);
          break;
        }
        default: {
          modification;
          throw new Error(\`Invalid modification \${modification.type}\`);
        }
      }
    }
  }
  queryId(udfPath, args) {
    const canonicalizedUdfPath = canonicalizeUdfPath(udfPath);
    const queryToken = serializePathAndArgs(canonicalizedUdfPath, args);
    const existingEntry = this.querySet.get(queryToken);
    if (existingEntry !== void 0) {
      return existingEntry.id;
    }
    return null;
  }
  isCurrentOrNewerAuthVersion(version2) {
    return version2 >= this.identityVersion;
  }
  getAuth() {
    return this.auth;
  }
  setAuth(value) {
    this.auth = {
      tokenType: "User",
      value
    };
    const baseVersion = this.identityVersion;
    if (!this.paused) {
      this.identityVersion = baseVersion + 1;
    }
    return {
      type: "Authenticate",
      baseVersion,
      ...this.auth
    };
  }
  setAdminAuth(value, actingAs) {
    const auth = {
      tokenType: "Admin",
      value,
      impersonating: actingAs
    };
    this.auth = auth;
    const baseVersion = this.identityVersion;
    if (!this.paused) {
      this.identityVersion = baseVersion + 1;
    }
    return {
      type: "Authenticate",
      baseVersion,
      ...auth
    };
  }
  clearAuth() {
    this.auth = void 0;
    this.markAuthCompletion();
    const baseVersion = this.identityVersion;
    if (!this.paused) {
      this.identityVersion = baseVersion + 1;
    }
    return {
      type: "Authenticate",
      tokenType: "None",
      baseVersion
    };
  }
  hasAuth() {
    return !!this.auth;
  }
  isNewAuth(value) {
    return this.auth?.value !== value;
  }
  queryPath(queryId) {
    const pathAndArgs = this.queryIdToToken.get(queryId);
    if (pathAndArgs) {
      return this.querySet.get(pathAndArgs).canonicalizedUdfPath;
    }
    return null;
  }
  queryArgs(queryId) {
    const pathAndArgs = this.queryIdToToken.get(queryId);
    if (pathAndArgs) {
      return this.querySet.get(pathAndArgs).args;
    }
    return null;
  }
  queryToken(queryId) {
    return this.queryIdToToken.get(queryId) ?? null;
  }
  queryJournal(queryToken) {
    return this.querySet.get(queryToken)?.journal;
  }
  restart() {
    this.unpause();
    this.outstandingQueriesOlderThanRestart.clear();
    const modifications = [];
    for (const localQuery of this.querySet.values()) {
      const add = {
        type: "Add",
        queryId: localQuery.id,
        udfPath: localQuery.canonicalizedUdfPath,
        args: [convexToJson(localQuery.args)],
        journal: localQuery.journal,
        componentPath: localQuery.componentPath
      };
      modifications.push(add);
      this.outstandingQueriesOlderThanRestart.add(localQuery.id);
    }
    this.querySetVersion = 1;
    const querySet = {
      type: "ModifyQuerySet",
      baseVersion: 0,
      newVersion: 1,
      modifications
    };
    if (!this.auth) {
      this.identityVersion = 0;
      return [querySet, void 0];
    }
    this.outstandingAuthOlderThanRestart = true;
    const authenticate = {
      type: "Authenticate",
      baseVersion: 0,
      ...this.auth
    };
    this.identityVersion = 1;
    return [querySet, authenticate];
  }
  pause() {
    this.paused = true;
  }
  resume() {
    const querySet = this.pendingQuerySetModifications.size > 0 ? {
      type: "ModifyQuerySet",
      baseVersion: this.querySetVersion,
      newVersion: ++this.querySetVersion,
      modifications: Array.from(
        this.pendingQuerySetModifications.values()
      )
    } : void 0;
    const authenticate = this.auth !== void 0 ? {
      type: "Authenticate",
      baseVersion: this.identityVersion++,
      ...this.auth
    } : void 0;
    this.unpause();
    return [querySet, authenticate];
  }
  unpause() {
    this.paused = false;
    this.pendingQuerySetModifications.clear();
  }
  removeSubscriber(queryToken) {
    const localQuery = this.querySet.get(queryToken);
    if (localQuery.numSubscribers > 1) {
      localQuery.numSubscribers -= 1;
      return null;
    } else {
      this.querySet.delete(queryToken);
      this.queryIdToToken.delete(localQuery.id);
      this.outstandingQueriesOlderThanRestart.delete(localQuery.id);
      const baseVersion = this.querySetVersion;
      const newVersion = this.querySetVersion + 1;
      const remove = {
        type: "Remove",
        queryId: localQuery.id
      };
      if (this.paused) {
        if (this.pendingQuerySetModifications.has(localQuery.id)) {
          this.pendingQuerySetModifications.delete(localQuery.id);
        } else {
          this.pendingQuerySetModifications.set(localQuery.id, remove);
        }
      } else {
        this.querySetVersion = newVersion;
      }
      return {
        type: "ModifyQuerySet",
        baseVersion,
        newVersion,
        modifications: [remove]
      };
    }
  }
};

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/request_manager.js
var __defProp5 = Object.defineProperty;
var __defNormalProp4 = (obj, key, value) => key in obj ? __defProp5(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField4 = (obj, key, value) => __defNormalProp4(obj, typeof key !== "symbol" ? key + "" : key, value);
var RequestManager = class {
  constructor(logger, markConnectionStateDirty) {
    this.logger = logger;
    this.markConnectionStateDirty = markConnectionStateDirty;
    __publicField4(this, "inflightRequests");
    __publicField4(this, "requestsOlderThanRestart");
    __publicField4(this, "inflightMutationsCount", 0);
    __publicField4(this, "inflightActionsCount", 0);
    this.inflightRequests = /* @__PURE__ */ new Map();
    this.requestsOlderThanRestart = /* @__PURE__ */ new Set();
  }
  request(message, sent) {
    const result = new Promise((resolve) => {
      const status = sent ? "Requested" : "NotSent";
      this.inflightRequests.set(message.requestId, {
        message,
        status: { status, requestedAt: /* @__PURE__ */ new Date(), onResult: resolve }
      });
      if (message.type === "Mutation") {
        this.inflightMutationsCount++;
      } else if (message.type === "Action") {
        this.inflightActionsCount++;
      }
    });
    this.markConnectionStateDirty();
    return result;
  }
  /**
   * Update the state after receiving a response.
   *
   * @returns A RequestId if the request is complete and its optimistic update
   * can be dropped, null otherwise.
   */
  onResponse(response) {
    const requestInfo = this.inflightRequests.get(response.requestId);
    if (requestInfo === void 0) {
      return null;
    }
    if (requestInfo.status.status === "Completed") {
      return null;
    }
    const udfType = requestInfo.message.type === "Mutation" ? "mutation" : "action";
    const udfPath = requestInfo.message.udfPath;
    for (const line of response.logLines) {
      logForFunction(this.logger, "info", udfType, udfPath, line);
    }
    const status = requestInfo.status;
    let result;
    let onResolve;
    if (response.success) {
      result = {
        success: true,
        logLines: response.logLines,
        value: jsonToConvex(response.result)
      };
      onResolve = () => status.onResult(result);
    } else {
      const errorMessage = response.result;
      const { errorData } = response;
      logForFunction(this.logger, "error", udfType, udfPath, errorMessage);
      result = {
        success: false,
        errorMessage,
        errorData: errorData !== void 0 ? jsonToConvex(errorData) : void 0,
        logLines: response.logLines
      };
      onResolve = () => status.onResult(result);
    }
    if (response.type === "ActionResponse" || !response.success) {
      onResolve();
      this.inflightRequests.delete(response.requestId);
      this.requestsOlderThanRestart.delete(response.requestId);
      if (requestInfo.message.type === "Action") {
        this.inflightActionsCount--;
      } else if (requestInfo.message.type === "Mutation") {
        this.inflightMutationsCount--;
      }
      this.markConnectionStateDirty();
      return { requestId: response.requestId, result };
    }
    requestInfo.status = {
      status: "Completed",
      result,
      ts: response.ts,
      onResolve
    };
    return null;
  }
  // Remove and returns completed requests.
  removeCompleted(ts) {
    const completeRequests = /* @__PURE__ */ new Map();
    for (const [requestId, requestInfo] of this.inflightRequests.entries()) {
      const status = requestInfo.status;
      if (status.status === "Completed" && status.ts.lessThanOrEqual(ts)) {
        status.onResolve();
        completeRequests.set(requestId, status.result);
        if (requestInfo.message.type === "Mutation") {
          this.inflightMutationsCount--;
        } else if (requestInfo.message.type === "Action") {
          this.inflightActionsCount--;
        }
        this.inflightRequests.delete(requestId);
        this.requestsOlderThanRestart.delete(requestId);
      }
    }
    if (completeRequests.size > 0) {
      this.markConnectionStateDirty();
    }
    return completeRequests;
  }
  restart() {
    this.requestsOlderThanRestart = new Set(this.inflightRequests.keys());
    const allMessages = [];
    for (const [requestId, value] of this.inflightRequests) {
      if (value.status.status === "NotSent") {
        value.status.status = "Requested";
        allMessages.push(value.message);
        continue;
      }
      if (value.message.type === "Mutation") {
        allMessages.push(value.message);
      } else if (value.message.type === "Action") {
        this.inflightRequests.delete(requestId);
        this.requestsOlderThanRestart.delete(requestId);
        this.inflightActionsCount--;
        if (value.status.status === "Completed") {
          throw new Error("Action should never be in 'Completed' state");
        }
        value.status.onResult({
          success: false,
          errorMessage: "Connection lost while action was in flight",
          logLines: []
        });
      }
    }
    this.markConnectionStateDirty();
    return allMessages;
  }
  resume() {
    const allMessages = [];
    for (const [, value] of this.inflightRequests) {
      if (value.status.status === "NotSent") {
        value.status.status = "Requested";
        allMessages.push(value.message);
        continue;
      }
    }
    return allMessages;
  }
  /**
   * @returns true if there are any requests that have been requested but have
   * not be completed yet.
   */
  hasIncompleteRequests() {
    for (const requestInfo of this.inflightRequests.values()) {
      if (requestInfo.status.status === "Requested") {
        return true;
      }
    }
    return false;
  }
  /**
   * @returns true if there are any inflight requests, including ones that have
   * completed on the server, but have not been applied.
   */
  hasInflightRequests() {
    return this.inflightRequests.size > 0;
  }
  /**
   * @returns true if there are any inflight requests, that have been hanging around
   * since prior to the most recent restart.
   */
  hasSyncedPastLastReconnect() {
    return this.requestsOlderThanRestart.size === 0;
  }
  timeOfOldestInflightRequest() {
    if (this.inflightRequests.size === 0) {
      return null;
    }
    let oldestInflightRequest = Date.now();
    for (const request of this.inflightRequests.values()) {
      if (request.status.status !== "Completed") {
        if (request.status.requestedAt.getTime() < oldestInflightRequest) {
          oldestInflightRequest = request.status.requestedAt.getTime();
        }
      }
    }
    return new Date(oldestInflightRequest);
  }
  /**
   * @returns The number of mutations currently in flight.
   */
  inflightMutations() {
    return this.inflightMutationsCount;
  }
  /**
   * @returns The number of actions currently in flight.
   */
  inflightActions() {
    return this.inflightActionsCount;
  }
};

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/server/functionName.js
var functionName = Symbol.for("functionName");

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/server/components/paths.js
var toReferencePath = Symbol.for("toReferencePath");
function extractReferencePath(reference) {
  return reference[toReferencePath] ?? null;
}
function isFunctionHandle(s) {
  return s.startsWith("function://");
}
function getFunctionAddress(functionReference) {
  let functionAddress;
  if (typeof functionReference === "string") {
    if (isFunctionHandle(functionReference)) {
      functionAddress = { functionHandle: functionReference };
    } else {
      functionAddress = { name: functionReference };
    }
  } else if (functionReference[functionName]) {
    functionAddress = { name: functionReference[functionName] };
  } else {
    const referencePath = extractReferencePath(functionReference);
    if (!referencePath) {
      throw new Error(\`\${functionReference} is not a functionReference\`);
    }
    functionAddress = { reference: referencePath };
  }
  return functionAddress;
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/server/api.js
function getFunctionName(functionReference) {
  const address = getFunctionAddress(functionReference);
  if (address.name === void 0) {
    if (address.functionHandle !== void 0) {
      throw new Error(
        \`Expected function reference like "api.file.func" or "internal.file.func", but received function handle \${address.functionHandle}\`
      );
    } else if (address.reference !== void 0) {
      throw new Error(
        \`Expected function reference in the current component like "api.file.func" or "internal.file.func", but received reference \${address.reference}\`
      );
    }
    throw new Error(
      \`Expected function reference like "api.file.func" or "internal.file.func", but received \${JSON.stringify(address)}\`
    );
  }
  if (typeof functionReference === "string") return functionReference;
  const name = functionReference[functionName];
  if (!name) {
    throw new Error(\`\${functionReference} is not a functionReference\`);
  }
  return name;
}
function createApi(pathParts = []) {
  const handler = {
    get(_, prop) {
      if (typeof prop === "string") {
        const newParts = [...pathParts, prop];
        return createApi(newParts);
      } else if (prop === functionName) {
        if (pathParts.length < 2) {
          const found = ["api", ...pathParts].join(".");
          throw new Error(
            \`API path is expected to be of the form \\\`api.moduleName.functionName\\\`. Found: \\\`\${found}\\\`\`
          );
        }
        const path3 = pathParts.slice(0, -1).join("/");
        const exportName = pathParts[pathParts.length - 1];
        if (exportName === "default") {
          return path3;
        } else {
          return path3 + ":" + exportName;
        }
      } else if (prop === Symbol.toStringTag) {
        return "FunctionReference";
      } else {
        return void 0;
      }
    }
  };
  return new Proxy({}, handler);
}
var anyApi = createApi();

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/optimistic_updates_impl.js
var __defProp6 = Object.defineProperty;
var __defNormalProp5 = (obj, key, value) => key in obj ? __defProp6(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField5 = (obj, key, value) => __defNormalProp5(obj, typeof key !== "symbol" ? key + "" : key, value);
var OptimisticLocalStoreImpl = class _OptimisticLocalStoreImpl {
  constructor(queryResults) {
    __publicField5(this, "queryResults");
    __publicField5(this, "modifiedQueries");
    this.queryResults = queryResults;
    this.modifiedQueries = [];
  }
  getQuery(query, ...args) {
    const queryArgs = parseArgs(args[0]);
    const name = getFunctionName(query);
    const queryResult = this.queryResults.get(
      serializePathAndArgs(name, queryArgs)
    );
    if (queryResult === void 0) {
      return void 0;
    }
    return _OptimisticLocalStoreImpl.queryValue(queryResult.result);
  }
  getAllQueries(query) {
    const queriesWithName = [];
    const name = getFunctionName(query);
    for (const queryResult of this.queryResults.values()) {
      if (queryResult.udfPath === canonicalizeUdfPath(name)) {
        queriesWithName.push({
          args: queryResult.args,
          value: _OptimisticLocalStoreImpl.queryValue(queryResult.result)
        });
      }
    }
    return queriesWithName;
  }
  setQuery(queryReference, args, value) {
    const queryArgs = parseArgs(args);
    const name = getFunctionName(queryReference);
    const queryToken = serializePathAndArgs(name, queryArgs);
    let result;
    if (value === void 0) {
      result = void 0;
    } else {
      result = {
        success: true,
        value,
        // It's an optimistic update, so there are no function logs to show.
        logLines: []
      };
    }
    const query = {
      udfPath: name,
      args: queryArgs,
      result
    };
    this.queryResults.set(queryToken, query);
    this.modifiedQueries.push(queryToken);
  }
  static queryValue(result) {
    if (result === void 0) {
      return void 0;
    } else if (result.success) {
      return result.value;
    } else {
      return void 0;
    }
  }
};
var OptimisticQueryResults = class {
  constructor() {
    __publicField5(this, "queryResults");
    __publicField5(this, "optimisticUpdates");
    this.queryResults = /* @__PURE__ */ new Map();
    this.optimisticUpdates = [];
  }
  /**
   * Apply all optimistic updates on top of server query results
   */
  ingestQueryResultsFromServer(serverQueryResults, optimisticUpdatesToDrop) {
    this.optimisticUpdates = this.optimisticUpdates.filter((updateAndId) => {
      return !optimisticUpdatesToDrop.has(updateAndId.mutationId);
    });
    const oldQueryResults = this.queryResults;
    this.queryResults = new Map(serverQueryResults);
    const localStore = new OptimisticLocalStoreImpl(this.queryResults);
    for (const updateAndId of this.optimisticUpdates) {
      updateAndId.update(localStore);
    }
    const changedQueries = [];
    for (const [queryToken, query] of this.queryResults) {
      const oldQuery = oldQueryResults.get(queryToken);
      if (oldQuery === void 0 || oldQuery.result !== query.result) {
        changedQueries.push(queryToken);
      }
    }
    return changedQueries;
  }
  applyOptimisticUpdate(update, mutationId) {
    this.optimisticUpdates.push({
      update,
      mutationId
    });
    const localStore = new OptimisticLocalStoreImpl(this.queryResults);
    update(localStore);
    return localStore.modifiedQueries;
  }
  /**
   * "Raw" with respect to errors vs values, but query results still have
   * optimistic updates applied.
   *
   * @internal
   */
  rawQueryResult(queryToken) {
    const query = this.queryResults.get(queryToken);
    if (query === void 0) {
      return void 0;
    }
    return query.result;
  }
  queryResult(queryToken) {
    const query = this.queryResults.get(queryToken);
    if (query === void 0) {
      return void 0;
    }
    const result = query.result;
    if (result === void 0) {
      return void 0;
    } else if (result.success) {
      return result.value;
    } else {
      if (result.errorData !== void 0) {
        throw forwardData(
          result,
          new ConvexError(
            createHybridErrorStacktrace("query", query.udfPath, result)
          )
        );
      }
      throw new Error(
        createHybridErrorStacktrace("query", query.udfPath, result)
      );
    }
  }
  hasQueryResult(queryToken) {
    return this.queryResults.get(queryToken) !== void 0;
  }
  /**
   * @internal
   */
  queryLogs(queryToken) {
    const query = this.queryResults.get(queryToken);
    return query?.result?.logLines;
  }
};

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/vendor/long.js
var __defProp7 = Object.defineProperty;
var __defNormalProp6 = (obj, key, value) => key in obj ? __defProp7(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField6 = (obj, key, value) => __defNormalProp6(obj, typeof key !== "symbol" ? key + "" : key, value);
var Long = class _Long {
  constructor(low, high) {
    __publicField6(this, "low");
    __publicField6(this, "high");
    __publicField6(this, "__isUnsignedLong__");
    this.low = low | 0;
    this.high = high | 0;
    this.__isUnsignedLong__ = true;
  }
  static isLong(obj) {
    return (obj && obj.__isUnsignedLong__) === true;
  }
  // prettier-ignore
  static fromBytesLE(bytes) {
    return new _Long(
      bytes[0] | bytes[1] << 8 | bytes[2] << 16 | bytes[3] << 24,
      bytes[4] | bytes[5] << 8 | bytes[6] << 16 | bytes[7] << 24
    );
  }
  // prettier-ignore
  toBytesLE() {
    const hi = this.high;
    const lo = this.low;
    return [
      lo & 255,
      lo >>> 8 & 255,
      lo >>> 16 & 255,
      lo >>> 24,
      hi & 255,
      hi >>> 8 & 255,
      hi >>> 16 & 255,
      hi >>> 24
    ];
  }
  static fromNumber(value) {
    if (isNaN(value)) return UZERO;
    if (value < 0) return UZERO;
    if (value >= TWO_PWR_64_DBL) return MAX_UNSIGNED_VALUE;
    return new _Long(value % TWO_PWR_32_DBL | 0, value / TWO_PWR_32_DBL | 0);
  }
  toString() {
    return (BigInt(this.high) * BigInt(TWO_PWR_32_DBL) + BigInt(this.low)).toString();
  }
  equals(other) {
    if (!_Long.isLong(other)) other = _Long.fromValue(other);
    if (this.high >>> 31 === 1 && other.high >>> 31 === 1) return false;
    return this.high === other.high && this.low === other.low;
  }
  notEquals(other) {
    return !this.equals(other);
  }
  comp(other) {
    if (!_Long.isLong(other)) other = _Long.fromValue(other);
    if (this.equals(other)) return 0;
    return other.high >>> 0 > this.high >>> 0 || other.high === this.high && other.low >>> 0 > this.low >>> 0 ? -1 : 1;
  }
  lessThanOrEqual(other) {
    return this.comp(
      /* validates */
      other
    ) <= 0;
  }
  static fromValue(val) {
    if (typeof val === "number") return _Long.fromNumber(val);
    return new _Long(val.low, val.high);
  }
};
var UZERO = new Long(0, 0);
var TWO_PWR_16_DBL = 1 << 16;
var TWO_PWR_32_DBL = TWO_PWR_16_DBL * TWO_PWR_16_DBL;
var TWO_PWR_64_DBL = TWO_PWR_32_DBL * TWO_PWR_32_DBL;
var MAX_UNSIGNED_VALUE = new Long(4294967295 | 0, 4294967295 | 0);

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/remote_query_set.js
var __defProp8 = Object.defineProperty;
var __defNormalProp7 = (obj, key, value) => key in obj ? __defProp8(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField7 = (obj, key, value) => __defNormalProp7(obj, typeof key !== "symbol" ? key + "" : key, value);
var RemoteQuerySet = class {
  constructor(queryPath, logger) {
    __publicField7(this, "version");
    __publicField7(this, "remoteQuerySet");
    __publicField7(this, "queryPath");
    __publicField7(this, "logger");
    this.version = { querySet: 0, ts: Long.fromNumber(0), identity: 0 };
    this.remoteQuerySet = /* @__PURE__ */ new Map();
    this.queryPath = queryPath;
    this.logger = logger;
  }
  transition(transition) {
    const start = transition.startVersion;
    if (this.version.querySet !== start.querySet || this.version.ts.notEquals(start.ts) || this.version.identity !== start.identity) {
      throw new Error(
        \`Invalid start version: \${start.ts.toString()}:\${start.querySet}:\${start.identity}, transitioning from \${this.version.ts.toString()}:\${this.version.querySet}:\${this.version.identity}\`
      );
    }
    for (const modification of transition.modifications) {
      switch (modification.type) {
        case "QueryUpdated": {
          const queryPath = this.queryPath(modification.queryId);
          if (queryPath) {
            for (const line of modification.logLines) {
              logForFunction(this.logger, "info", "query", queryPath, line);
            }
          }
          const value = jsonToConvex(modification.value ?? null);
          this.remoteQuerySet.set(modification.queryId, {
            success: true,
            value,
            logLines: modification.logLines
          });
          break;
        }
        case "QueryFailed": {
          const queryPath = this.queryPath(modification.queryId);
          if (queryPath) {
            for (const line of modification.logLines) {
              logForFunction(this.logger, "info", "query", queryPath, line);
            }
          }
          const { errorData } = modification;
          this.remoteQuerySet.set(modification.queryId, {
            success: false,
            errorMessage: modification.errorMessage,
            errorData: errorData !== void 0 ? jsonToConvex(errorData) : void 0,
            logLines: modification.logLines
          });
          break;
        }
        case "QueryRemoved": {
          this.remoteQuerySet.delete(modification.queryId);
          break;
        }
        default: {
          modification;
          throw new Error(\`Invalid modification \${modification.type}\`);
        }
      }
    }
    this.version = transition.endVersion;
  }
  remoteQueryResults() {
    return this.remoteQuerySet;
  }
  timestamp() {
    return this.version.ts;
  }
};

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/protocol.js
function u64ToLong(encoded) {
  const integerBytes = base64_exports.toByteArray(encoded);
  return Long.fromBytesLE(Array.from(integerBytes));
}
function longToU64(raw) {
  const integerBytes = new Uint8Array(raw.toBytesLE());
  return base64_exports.fromByteArray(integerBytes);
}
function parseServerMessage(encoded) {
  switch (encoded.type) {
    case "FatalError":
    case "AuthError":
    case "ActionResponse":
    case "TransitionChunk":
    case "Ping": {
      return { ...encoded };
    }
    case "MutationResponse": {
      if (encoded.success) {
        return { ...encoded, ts: u64ToLong(encoded.ts) };
      } else {
        return { ...encoded };
      }
    }
    case "Transition": {
      return {
        ...encoded,
        startVersion: {
          ...encoded.startVersion,
          ts: u64ToLong(encoded.startVersion.ts)
        },
        endVersion: {
          ...encoded.endVersion,
          ts: u64ToLong(encoded.endVersion.ts)
        }
      };
    }
    default: {
      encoded;
    }
  }
  return void 0;
}
function encodeClientMessage(message) {
  switch (message.type) {
    case "Authenticate":
    case "ModifyQuerySet":
    case "Mutation":
    case "Action":
    case "Event": {
      return { ...message };
    }
    case "Connect": {
      if (message.maxObservedTimestamp !== void 0) {
        return {
          ...message,
          maxObservedTimestamp: longToU64(message.maxObservedTimestamp)
        };
      } else {
        return { ...message, maxObservedTimestamp: void 0 };
      }
    }
    default: {
      message;
    }
  }
  return void 0;
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/web_socket_manager.js
var __defProp9 = Object.defineProperty;
var __defNormalProp8 = (obj, key, value) => key in obj ? __defProp9(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField8 = (obj, key, value) => __defNormalProp8(obj, typeof key !== "symbol" ? key + "" : key, value);
var CLOSE_NORMAL = 1e3;
var CLOSE_GOING_AWAY = 1001;
var CLOSE_NO_STATUS = 1005;
var CLOSE_NOT_FOUND = 4040;
var firstTime;
function monotonicMillis() {
  if (firstTime === void 0) {
    firstTime = Date.now();
  }
  if (typeof performance === "undefined" || !performance.now) {
    return Date.now();
  }
  return Math.round(firstTime + performance.now());
}
function prettyNow() {
  return \`t=\${Math.round((monotonicMillis() - firstTime) / 100) / 10}s\`;
}
var serverDisconnectErrors = {
  // A known error, e.g. during a restart or push
  InternalServerError: { timeout: 1e3 },
  // ErrorMetadata::overloaded() messages that we realy should back off
  SubscriptionsWorkerFullError: { timeout: 3e3 },
  TooManyConcurrentRequests: { timeout: 3e3 },
  CommitterFullError: { timeout: 3e3 },
  AwsTooManyRequestsException: { timeout: 3e3 },
  ExecuteFullError: { timeout: 3e3 },
  SystemTimeoutError: { timeout: 3e3 },
  ExpiredInQueue: { timeout: 3e3 },
  // ErrorMetadata::feature_temporarily_unavailable() that typically indicate a deploy just happened
  VectorIndexesUnavailable: { timeout: 1e3 },
  SearchIndexesUnavailable: { timeout: 1e3 },
  TableSummariesUnavailable: { timeout: 1e3 },
  // More ErrorMetadata::overloaded()
  VectorIndexTooLarge: { timeout: 3e3 },
  TextIndexTooLarge: { timeout: 3e3 },
  TooManyWritesInTimePeriod: { timeout: 3e3 }
};
function classifyDisconnectError(s) {
  if (s === void 0) return "Unknown";
  for (const prefix of Object.keys(
    serverDisconnectErrors
  )) {
    if (s.startsWith(prefix)) {
      return prefix;
    }
  }
  return "Unknown";
}
var WebSocketManager = class {
  constructor(uri, callbacks, webSocketConstructor, logger, markConnectionStateDirty, debug) {
    this.markConnectionStateDirty = markConnectionStateDirty;
    this.debug = debug;
    __publicField8(this, "socket");
    __publicField8(this, "connectionCount");
    __publicField8(this, "_hasEverConnected", false);
    __publicField8(this, "lastCloseReason");
    __publicField8(this, "transitionChunkBuffer", null);
    __publicField8(this, "defaultInitialBackoff");
    __publicField8(this, "maxBackoff");
    __publicField8(this, "retries");
    __publicField8(this, "serverInactivityThreshold");
    __publicField8(this, "reconnectDueToServerInactivityTimeout");
    __publicField8(this, "scheduledReconnect", null);
    __publicField8(this, "networkOnlineHandler", null);
    __publicField8(this, "pendingNetworkRecoveryInfo", null);
    __publicField8(this, "uri");
    __publicField8(this, "onOpen");
    __publicField8(this, "onResume");
    __publicField8(this, "onMessage");
    __publicField8(this, "webSocketConstructor");
    __publicField8(this, "logger");
    __publicField8(this, "onServerDisconnectError");
    this.webSocketConstructor = webSocketConstructor;
    this.socket = { state: "disconnected" };
    this.connectionCount = 0;
    this.lastCloseReason = "InitialConnect";
    this.defaultInitialBackoff = 1e3;
    this.maxBackoff = 16e3;
    this.retries = 0;
    this.serverInactivityThreshold = 6e4;
    this.reconnectDueToServerInactivityTimeout = null;
    this.uri = uri;
    this.onOpen = callbacks.onOpen;
    this.onResume = callbacks.onResume;
    this.onMessage = callbacks.onMessage;
    this.onServerDisconnectError = callbacks.onServerDisconnectError;
    this.logger = logger;
    this.setupNetworkListener();
    this.connect();
  }
  setSocketState(state) {
    this.socket = state;
    this._logVerbose(
      \`socket state changed: \${this.socket.state}, paused: \${"paused" in this.socket ? this.socket.paused : void 0}\`
    );
    this.markConnectionStateDirty();
  }
  setupNetworkListener() {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
      return;
    }
    if (this.networkOnlineHandler !== null) {
      return;
    }
    this.networkOnlineHandler = () => {
      this._logVerbose("network online event detected");
      this.tryReconnectImmediately();
    };
    window.addEventListener("online", this.networkOnlineHandler);
    this._logVerbose("network online event listener registered");
  }
  cleanupNetworkListener() {
    if (this.networkOnlineHandler && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("online", this.networkOnlineHandler);
      this.networkOnlineHandler = null;
      this._logVerbose("network online event listener removed");
    }
  }
  assembleTransition(chunk) {
    if (chunk.partNumber < 0 || chunk.partNumber >= chunk.totalParts || chunk.totalParts === 0 || this.transitionChunkBuffer && (this.transitionChunkBuffer.totalParts !== chunk.totalParts || this.transitionChunkBuffer.transitionId !== chunk.transitionId)) {
      this.transitionChunkBuffer = null;
      throw new Error("Invalid TransitionChunk");
    }
    if (this.transitionChunkBuffer === null) {
      this.transitionChunkBuffer = {
        chunks: [],
        totalParts: chunk.totalParts,
        transitionId: chunk.transitionId
      };
    }
    if (chunk.partNumber !== this.transitionChunkBuffer.chunks.length) {
      const expectedLength = this.transitionChunkBuffer.chunks.length;
      this.transitionChunkBuffer = null;
      throw new Error(
        \`TransitionChunk received out of order: expected part \${expectedLength}, got \${chunk.partNumber}\`
      );
    }
    this.transitionChunkBuffer.chunks.push(chunk.chunk);
    if (this.transitionChunkBuffer.chunks.length === chunk.totalParts) {
      const fullJson = this.transitionChunkBuffer.chunks.join("");
      this.transitionChunkBuffer = null;
      const transition = parseServerMessage(JSON.parse(fullJson));
      if (transition.type !== "Transition") {
        throw new Error(
          \`Expected Transition, got \${transition.type} after assembling chunks\`
        );
      }
      return transition;
    }
    return null;
  }
  connect() {
    if (this.socket.state === "terminated") {
      return;
    }
    if (this.socket.state !== "disconnected" && this.socket.state !== "stopped") {
      throw new Error(
        "Didn't start connection from disconnected state: " + this.socket.state
      );
    }
    const ws = new this.webSocketConstructor(this.uri);
    this._logVerbose("constructed WebSocket");
    this.setSocketState({
      state: "connecting",
      ws,
      paused: "no"
    });
    this.resetServerInactivityTimeout();
    ws.onopen = () => {
      this.logger.logVerbose("begin ws.onopen");
      if (this.socket.state !== "connecting") {
        throw new Error("onopen called with socket not in connecting state");
      }
      this.setSocketState({
        state: "ready",
        ws,
        paused: this.socket.paused === "yes" ? "uninitialized" : "no"
      });
      this.resetServerInactivityTimeout();
      if (this.socket.paused === "no") {
        this._hasEverConnected = true;
        this.onOpen({
          connectionCount: this.connectionCount,
          lastCloseReason: this.lastCloseReason,
          clientTs: monotonicMillis()
        });
      }
      if (this.lastCloseReason !== "InitialConnect") {
        if (this.lastCloseReason) {
          this.logger.log(
            "WebSocket reconnected at",
            prettyNow(),
            "after disconnect due to",
            this.lastCloseReason
          );
        } else {
          this.logger.log("WebSocket reconnected at", prettyNow());
        }
      }
      this.connectionCount += 1;
      this.lastCloseReason = null;
      if (this.pendingNetworkRecoveryInfo !== null) {
        const { timeSavedMs } = this.pendingNetworkRecoveryInfo;
        this.pendingNetworkRecoveryInfo = null;
        this.sendMessage({
          type: "Event",
          eventType: "NetworkRecoveryReconnect",
          event: { timeSavedMs }
        });
        this.logger.log(
          \`Network recovery reconnect saved ~\${Math.round(timeSavedMs / 1e3)}s of waiting\`
        );
      }
    };
    ws.onerror = (error) => {
      this.transitionChunkBuffer = null;
      const message = error.message;
      if (message) {
        this.logger.log(\`WebSocket error message: \${message}\`);
      }
    };
    ws.onmessage = (message) => {
      this.resetServerInactivityTimeout();
      const messageLength = message.data.length;
      let serverMessage = parseServerMessage(JSON.parse(message.data));
      this._logVerbose(\`received ws message with type \${serverMessage.type}\`);
      if (serverMessage.type === "Ping") {
        return;
      }
      if (serverMessage.type === "TransitionChunk") {
        const transition = this.assembleTransition(serverMessage);
        if (!transition) {
          return;
        }
        serverMessage = transition;
        this._logVerbose(
          \`assembled full ws message of type \${serverMessage.type}\`
        );
      }
      if (this.transitionChunkBuffer !== null) {
        this.transitionChunkBuffer = null;
        this.logger.log(
          \`Received unexpected \${serverMessage.type} while buffering TransitionChunks\`
        );
      }
      if (serverMessage.type === "Transition") {
        this.reportLargeTransition({
          messageLength,
          transition: serverMessage
        });
      }
      const response = this.onMessage(serverMessage);
      if (response.hasSyncedPastLastReconnect) {
        this.retries = 0;
        this.markConnectionStateDirty();
      }
    };
    ws.onclose = (event) => {
      this._logVerbose("begin ws.onclose");
      this.transitionChunkBuffer = null;
      if (this.lastCloseReason === null) {
        this.lastCloseReason = event.reason || \`closed with code \${event.code}\`;
      }
      if (event.code !== CLOSE_NORMAL && event.code !== CLOSE_GOING_AWAY && // This commonly gets fired on mobile apps when the app is backgrounded
      event.code !== CLOSE_NO_STATUS && event.code !== CLOSE_NOT_FOUND) {
        let msg = \`WebSocket closed with code \${event.code}\`;
        if (event.reason) {
          msg += \`: \${event.reason}\`;
        }
        this.logger.log(msg);
        if (this.onServerDisconnectError && event.reason) {
          this.onServerDisconnectError(msg);
        }
      }
      const reason = classifyDisconnectError(event.reason);
      this.scheduleReconnect(reason);
      return;
    };
  }
  /**
   * @returns The state of the {@link Socket}.
   */
  socketState() {
    return this.socket.state;
  }
  /**
   * @param message - A ClientMessage to send.
   * @returns Whether the message (might have been) sent.
   */
  sendMessage(message) {
    const messageForLog = {
      type: message.type,
      ...message.type === "Authenticate" && message.tokenType === "User" ? {
        value: \`...\${message.value.slice(-7)}\`
      } : {}
    };
    if (this.socket.state === "ready" && this.socket.paused === "no") {
      const encodedMessage = encodeClientMessage(message);
      const request = JSON.stringify(encodedMessage);
      let sent = false;
      try {
        this.socket.ws.send(request);
        sent = true;
      } catch (error) {
        this.logger.log(
          \`Failed to send message on WebSocket, reconnecting: \${error}\`
        );
        this.closeAndReconnect("FailedToSendMessage");
      }
      this._logVerbose(
        \`\${sent ? "sent" : "failed to send"} message with type \${message.type}: \${JSON.stringify(
          messageForLog
        )}\`
      );
      return true;
    }
    this._logVerbose(
      \`message not sent (socket state: \${this.socket.state}, paused: \${"paused" in this.socket ? this.socket.paused : void 0}): \${JSON.stringify(
        messageForLog
      )}\`
    );
    return false;
  }
  resetServerInactivityTimeout() {
    if (this.socket.state === "terminated") {
      return;
    }
    if (this.reconnectDueToServerInactivityTimeout !== null) {
      clearTimeout(this.reconnectDueToServerInactivityTimeout);
      this.reconnectDueToServerInactivityTimeout = null;
    }
    this.reconnectDueToServerInactivityTimeout = setTimeout(() => {
      this.closeAndReconnect("InactiveServer");
    }, this.serverInactivityThreshold);
  }
  scheduleReconnect(reason) {
    if (this.scheduledReconnect) {
      clearTimeout(this.scheduledReconnect.timeout);
      this.scheduledReconnect = null;
    }
    this.socket = { state: "disconnected" };
    const backoff = this.nextBackoff(reason);
    this.markConnectionStateDirty();
    this.logger.log(\`Attempting reconnect in \${Math.round(backoff)}ms\`);
    const scheduledAt = monotonicMillis();
    const timeoutId = setTimeout(() => {
      if (this.scheduledReconnect?.timeout === timeoutId) {
        this.scheduledReconnect = null;
        this.connect();
      }
    }, backoff);
    this.scheduledReconnect = {
      timeout: timeoutId,
      scheduledAt,
      backoffMs: backoff
    };
  }
  /**
   * Close the WebSocket and schedule a reconnect.
   *
   * This should be used when we hit an error and would like to restart the session.
   */
  closeAndReconnect(closeReason) {
    this._logVerbose(\`begin closeAndReconnect with reason \${closeReason}\`);
    switch (this.socket.state) {
      case "disconnected":
      case "terminated":
      case "stopped":
        return;
      case "connecting":
      case "ready": {
        this.lastCloseReason = closeReason;
        void this.close();
        this.scheduleReconnect("client");
        return;
      }
      default: {
        this.socket;
      }
    }
  }
  /**
   * Close the WebSocket, being careful to clear the onclose handler to avoid re-entrant
   * calls. Use this instead of directly calling \`ws.close()\`
   *
   * It is the callers responsibility to update the state after this method is called so that the
   * closed socket is not accessible or used again after this method is called
   */
  close() {
    this.transitionChunkBuffer = null;
    switch (this.socket.state) {
      case "disconnected":
      case "terminated":
      case "stopped":
        return Promise.resolve();
      case "connecting": {
        const ws = this.socket.ws;
        ws.onmessage = (_message) => {
          this._logVerbose("Ignoring message received after close");
        };
        return new Promise((r) => {
          ws.onclose = () => {
            this._logVerbose("Closed after connecting");
            r();
          };
          ws.onopen = () => {
            this._logVerbose("Opened after connecting");
            ws.close();
          };
        });
      }
      case "ready": {
        this._logVerbose("ws.close called");
        const ws = this.socket.ws;
        ws.onmessage = (_message) => {
          this._logVerbose("Ignoring message received after close");
        };
        const result = new Promise((r) => {
          ws.onclose = () => {
            r();
          };
        });
        ws.close();
        return result;
      }
      default: {
        this.socket;
        return Promise.resolve();
      }
    }
  }
  /**
   * Close the WebSocket and do not reconnect.
   * @returns A Promise that resolves when the WebSocket \`onClose\` callback is called.
   */
  terminate() {
    if (this.reconnectDueToServerInactivityTimeout) {
      clearTimeout(this.reconnectDueToServerInactivityTimeout);
    }
    if (this.scheduledReconnect) {
      clearTimeout(this.scheduledReconnect.timeout);
      this.scheduledReconnect = null;
    }
    this.cleanupNetworkListener();
    switch (this.socket.state) {
      case "terminated":
      case "stopped":
      case "disconnected":
      case "connecting":
      case "ready": {
        const result = this.close();
        this.setSocketState({ state: "terminated" });
        return result;
      }
      default: {
        this.socket;
        throw new Error(
          \`Invalid websocket state: \${this.socket.state}\`
        );
      }
    }
  }
  stop() {
    switch (this.socket.state) {
      case "terminated":
        return Promise.resolve();
      case "connecting":
      case "stopped":
      case "disconnected":
      case "ready": {
        this.cleanupNetworkListener();
        const result = this.close();
        this.socket = { state: "stopped" };
        return result;
      }
      default: {
        this.socket;
        return Promise.resolve();
      }
    }
  }
  /**
   * Create a new WebSocket after a previous \`stop()\`, unless \`terminate()\` was
   * called before.
   */
  tryRestart() {
    switch (this.socket.state) {
      case "stopped":
        break;
      case "terminated":
      case "connecting":
      case "ready":
      case "disconnected":
        this.logger.logVerbose("Restart called without stopping first");
        return;
      default: {
        this.socket;
      }
    }
    this.setupNetworkListener();
    this.connect();
  }
  pause() {
    switch (this.socket.state) {
      case "disconnected":
      case "stopped":
      case "terminated":
        return;
      case "connecting":
      case "ready": {
        this.socket = { ...this.socket, paused: "yes" };
        return;
      }
      default: {
        this.socket;
        return;
      }
    }
  }
  /**
   * Try to reconnect immediately, canceling any scheduled reconnect.
   * This is useful when detecting network recovery.
   * Only takes action if we're in disconnected state (waiting to reconnect).
   */
  tryReconnectImmediately() {
    this._logVerbose("tryReconnectImmediately called");
    if (this.socket.state !== "disconnected") {
      this._logVerbose(
        \`tryReconnectImmediately called but socket state is \${this.socket.state}, no action taken\`
      );
      return;
    }
    let timeSavedMs = null;
    if (this.scheduledReconnect) {
      const elapsed = monotonicMillis() - this.scheduledReconnect.scheduledAt;
      timeSavedMs = Math.max(0, this.scheduledReconnect.backoffMs - elapsed);
      this._logVerbose(
        \`would have waited \${Math.round(timeSavedMs)}ms more (backoff was \${Math.round(this.scheduledReconnect.backoffMs)}ms, elapsed \${Math.round(elapsed)}ms)\`
      );
      clearTimeout(this.scheduledReconnect.timeout);
      this.scheduledReconnect = null;
      this._logVerbose("canceled scheduled reconnect");
    }
    this.logger.log("Network recovery detected, reconnecting immediately");
    this.pendingNetworkRecoveryInfo = timeSavedMs !== null ? { timeSavedMs } : null;
    this.connect();
  }
  /**
   * Resume the state machine if previously paused.
   */
  resume() {
    switch (this.socket.state) {
      case "connecting":
        this.socket = { ...this.socket, paused: "no" };
        return;
      case "ready":
        if (this.socket.paused === "uninitialized") {
          this.socket = { ...this.socket, paused: "no" };
          this._hasEverConnected = true;
          this.onOpen({
            connectionCount: this.connectionCount,
            lastCloseReason: this.lastCloseReason,
            clientTs: monotonicMillis()
          });
        } else if (this.socket.paused === "yes") {
          this.socket = { ...this.socket, paused: "no" };
          this.onResume();
        }
        return;
      case "terminated":
      case "stopped":
      case "disconnected":
        return;
      default: {
        this.socket;
      }
    }
    this.connect();
  }
  connectionState() {
    return {
      isConnected: this.socket.state === "ready",
      hasEverConnected: this._hasEverConnected,
      connectionCount: this.connectionCount,
      connectionRetries: this.retries
    };
  }
  _logVerbose(message) {
    this.logger.logVerbose(message);
  }
  nextBackoff(reason) {
    const initialBackoff = reason === "client" ? 100 : reason === "Unknown" ? this.defaultInitialBackoff : serverDisconnectErrors[reason].timeout;
    const baseBackoff = initialBackoff * Math.pow(2, this.retries);
    this.retries += 1;
    const actualBackoff = Math.min(baseBackoff, this.maxBackoff);
    const jitter = actualBackoff * (Math.random() - 0.5);
    return actualBackoff + jitter;
  }
  reportLargeTransition({
    transition,
    messageLength
  }) {
    if (transition.clientClockSkew === void 0 || transition.serverTs === void 0) {
      return;
    }
    const transitionTransitTime = monotonicMillis() - // client time now
    // clientClockSkew = (server time + upstream latency) - client time
    // clientClockSkew is "how many milliseconds behind (slow) is the client clock"
    // but the latency of the Connect message inflates this, making it appear further behind
    transition.clientClockSkew - transition.serverTs / 1e6;
    const prettyTransitionTime = \`\${Math.round(transitionTransitTime)}ms\`;
    const prettyMessageMB = \`\${Math.round(messageLength / 1e4) / 100}MB\`;
    const bytesPerSecond = messageLength / (transitionTransitTime / 1e3);
    const prettyBytesPerSecond = \`\${Math.round(bytesPerSecond / 1e4) / 100}MB per second\`;
    this._logVerbose(
      \`received \${prettyMessageMB} transition in \${prettyTransitionTime} at \${prettyBytesPerSecond}\`
    );
    if (messageLength > 2e7) {
      this.logger.log(
        \`received query results totaling more that 20MB (\${prettyMessageMB}) which will take a long time to download on slower connections\`
      );
    } else if (transitionTransitTime > 2e4) {
      this.logger.log(
        \`received query results totaling \${prettyMessageMB} which took more than 20s to arrive (\${prettyTransitionTime})\`
      );
    }
    if (this.debug) {
      this.sendMessage({
        type: "Event",
        eventType: "ClientReceivedTransition",
        event: { transitionTransitTime, messageLength }
      });
    }
  }
};

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/session.js
var warnedAboutMathRandomFallback = false;
function newSessionId(logger) {
  const bytes = randomBytes(16, logger);
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    ""
  );
  return \`\${hex.slice(0, 8)}-\${hex.slice(8, 12)}-\${hex.slice(12, 16)}-\${hex.slice(16, 20)}-\${hex.slice(20)}\`;
}
function randomBytes(length, logger) {
  const bytes = new Uint8Array(length);
  const crypto = globalThis.crypto;
  if (typeof crypto?.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    if (!warnedAboutMathRandomFallback) {
      warnedAboutMathRandomFallback = true;
      logger.warn(
        '\`crypto.getRandomValues\` is not available, so Convex session IDs are generated with \`Math.random()\`. To improve security in React Native, run \`npm install react-native-get-random-values\` and add \`import "react-native-get-random-values";\` at the top of your entry file, before creating the Convex client.'
      );
    }
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytes;
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/vendor/jwt-decode/index.js
var InvalidTokenError = class extends Error {
};
InvalidTokenError.prototype.name = "InvalidTokenError";
function b64DecodeUnicode(str) {
  return decodeURIComponent(
    atob(str).replace(/(.)/g, (_m, p) => {
      let code2 = p.charCodeAt(0).toString(16).toUpperCase();
      if (code2.length < 2) {
        code2 = "0" + code2;
      }
      return "%" + code2;
    })
  );
}
function base64UrlDecode(str) {
  let output = str.replace(/-/g, "+").replace(/_/g, "/");
  switch (output.length % 4) {
    case 0:
      break;
    case 2:
      output += "==";
      break;
    case 3:
      output += "=";
      break;
    default:
      throw new Error("base64 string is not of the correct length");
  }
  try {
    return b64DecodeUnicode(output);
  } catch {
    return atob(output);
  }
}
function jwtDecode(token, options) {
  if (typeof token !== "string") {
    throw new InvalidTokenError("Invalid token specified: must be a string");
  }
  options || (options = {});
  const pos = options.header === true ? 0 : 1;
  const part = token.split(".")[pos];
  if (typeof part !== "string") {
    throw new InvalidTokenError(
      \`Invalid token specified: missing part #\${pos + 1}\`
    );
  }
  let decoded;
  try {
    decoded = base64UrlDecode(part);
  } catch (e) {
    throw new InvalidTokenError(
      \`Invalid token specified: invalid base64 for part #\${pos + 1} (\${e.message})\`
    );
  }
  try {
    return JSON.parse(decoded);
  } catch (e) {
    throw new InvalidTokenError(
      \`Invalid token specified: invalid json for part #\${pos + 1} (\${e.message})\`
    );
  }
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/authentication_manager.js
var __defProp10 = Object.defineProperty;
var __defNormalProp9 = (obj, key, value) => key in obj ? __defProp10(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField9 = (obj, key, value) => __defNormalProp9(obj, typeof key !== "symbol" ? key + "" : key, value);
var MAXIMUM_REFRESH_DELAY = 20 * 24 * 60 * 60 * 1e3;
var MAX_TOKEN_CONFIRMATION_ATTEMPTS = 2;
var AuthenticationManager = class {
  constructor(syncState, callbacks, config) {
    __publicField9(this, "authState", { state: "noAuth" });
    __publicField9(this, "configVersion", 0);
    __publicField9(this, "syncState");
    __publicField9(this, "authenticate");
    __publicField9(this, "stopSocket");
    __publicField9(this, "tryRestartSocket");
    __publicField9(this, "pauseSocket");
    __publicField9(this, "resumeSocket");
    __publicField9(this, "clearAuth");
    __publicField9(this, "logger");
    __publicField9(this, "refreshTokenLeewaySeconds");
    __publicField9(this, "initialAuthTokenReuse");
    __publicField9(this, "lastRefreshChange");
    __publicField9(this, "tokenConfirmationAttempts", 0);
    this.syncState = syncState;
    this.authenticate = callbacks.authenticate;
    this.stopSocket = callbacks.stopSocket;
    this.tryRestartSocket = callbacks.tryRestartSocket;
    this.pauseSocket = callbacks.pauseSocket;
    this.resumeSocket = callbacks.resumeSocket;
    this.clearAuth = callbacks.clearAuth;
    this.logger = config.logger;
    this.refreshTokenLeewaySeconds = config.refreshTokenLeewaySeconds;
    this.initialAuthTokenReuse = config.initialAuthTokenReuse;
    this.lastRefreshChange = false;
  }
  notifyRefreshChange(isRefreshing) {
    if (this.authState.state !== "noAuth" && this.authState.state !== "initialRefetch" && this.authState.config.onRefreshChange && this.lastRefreshChange !== isRefreshing) {
      this.lastRefreshChange = isRefreshing;
      this.authState.config.onRefreshChange(isRefreshing);
    }
  }
  async setConfig(fetchToken, onChange, onRefreshChange) {
    this.resetAuthState();
    this._logVerbose("pausing WS for auth token fetch");
    this.pauseSocket();
    const token = await this.fetchTokenAndGuardAgainstRace(fetchToken, {
      forceRefreshToken: false
    });
    if (token.isFromOutdatedConfig) {
      return;
    }
    const config = {
      fetchToken,
      onAuthChange: onChange,
      onRefreshChange
    };
    if (token.value) {
      this.setAuthState({
        state: "waitingForServerConfirmationOfCachedToken",
        config,
        hasRetried: false
      });
      this.authenticate(token.value);
    } else {
      this.setAuthState({
        state: "initialRefetch",
        config
      });
      await this.refetchToken();
    }
    this._logVerbose("resuming WS after auth token fetch");
    this.resumeSocket();
  }
  onTransition(serverMessage) {
    if (!this.syncState.isCurrentOrNewerAuthVersion(
      serverMessage.endVersion.identity
    )) {
      return;
    }
    if (serverMessage.endVersion.identity <= serverMessage.startVersion.identity) {
      return;
    }
    this._logVerbose(
      \`auth state is \${this.authState.state} when handling transition\`
    );
    this.syncState.markAuthCompletion();
    if (this.authState.state === "waitingForServerConfirmationOfCachedToken") {
      this._logVerbose("server confirmed auth token is valid");
      const cachedToken = this.syncState.getAuth()?.value;
      if (this.initialAuthTokenReuse && cachedToken) {
        this.scheduleTokenRefetch(cachedToken, serverMessage.clientClockSkew);
      } else {
        void this.refetchToken();
      }
      this.authState.config.onAuthChange(true);
      return;
    }
    if (this.authState.state === "waitingForServerConfirmationOfFreshToken") {
      this._logVerbose("server confirmed new auth token is valid");
      this.notifyRefreshChange(false);
      this.scheduleTokenRefetch(this.authState.token);
      this.tokenConfirmationAttempts = 0;
      if (!this.authState.hadAuth) {
        this.authState.config.onAuthChange(true);
      }
    }
  }
  onAuthError(serverMessage) {
    if (serverMessage.authUpdateAttempted === false && (this.authState.state === "waitingForServerConfirmationOfFreshToken" || this.authState.state === "waitingForServerConfirmationOfCachedToken")) {
      this._logVerbose("ignoring non-auth token expired error");
      return;
    }
    const { baseVersion } = serverMessage;
    if (!this.syncState.isCurrentOrNewerAuthVersion(baseVersion + 1)) {
      this._logVerbose("ignoring auth error for previous auth attempt");
      return;
    }
    void this.tryToReauthenticate(serverMessage);
    return;
  }
  // This is similar to \`refetchToken\` defined below, in fact we
  // don't represent them as different states, but it is different
  // in that we pause the WebSocket so that mutations
  // don't retry with bad auth.
  async tryToReauthenticate(serverMessage) {
    this._logVerbose(\`attempting to reauthenticate: \${serverMessage.error}\`);
    if (
      // No way to fetch another token, kaboom
      this.authState.state === "noAuth" || // We failed on a fresh token. After a small number of retries, we give up
      // and clear the auth state to avoid infinite retries.
      this.authState.state === "waitingForServerConfirmationOfFreshToken" && this.tokenConfirmationAttempts >= MAX_TOKEN_CONFIRMATION_ATTEMPTS
    ) {
      this.logger.error(
        \`Failed to authenticate: "\${serverMessage.error}", check your server auth config\`
      );
      if (this.syncState.hasAuth()) {
        this.syncState.clearAuth();
      }
      if (this.authState.state !== "noAuth") {
        this.setAndReportAuthFailed(this.authState.config.onAuthChange);
      }
      return;
    }
    if (this.authState.state === "waitingForServerConfirmationOfFreshToken") {
      this.tokenConfirmationAttempts++;
      this._logVerbose(
        \`retrying reauthentication, \${MAX_TOKEN_CONFIRMATION_ATTEMPTS - this.tokenConfirmationAttempts} attempts remaining\`
      );
    }
    this.notifyRefreshChange(true);
    await this.stopSocket();
    if (this.authState.state === "noAuth") {
      return;
    }
    const token = await this.fetchTokenAndGuardAgainstRace(
      this.authState.config.fetchToken,
      {
        forceRefreshToken: true
      }
    );
    if (token.isFromOutdatedConfig) {
      return;
    }
    if (token.value && this.syncState.isNewAuth(token.value)) {
      this.authenticate(token.value);
      this.setAuthState({
        state: "waitingForServerConfirmationOfFreshToken",
        config: this.authState.config,
        token: token.value,
        hadAuth: this.authState.state === "notRefetching" || this.authState.state === "waitingForScheduledRefetch"
      });
    } else {
      this._logVerbose("reauthentication failed, could not fetch a new token");
      if (this.syncState.hasAuth()) {
        this.syncState.clearAuth();
      }
      this.setAndReportAuthFailed(this.authState.config.onAuthChange);
    }
    this.tryRestartSocket();
  }
  // Force refetch the token and schedule another refetch
  // before the token expires - an active client should never
  // need to reauthenticate.
  async refetchToken() {
    if (this.authState.state === "noAuth") {
      return;
    }
    this._logVerbose("refetching auth token");
    const token = await this.fetchTokenAndGuardAgainstRace(
      this.authState.config.fetchToken,
      {
        forceRefreshToken: true
      }
    );
    if (token.isFromOutdatedConfig) {
      return;
    }
    if (token.value) {
      if (this.syncState.isNewAuth(token.value)) {
        this.setAuthState({
          state: "waitingForServerConfirmationOfFreshToken",
          hadAuth: this.syncState.hasAuth(),
          token: token.value,
          config: this.authState.config
        });
        this.authenticate(token.value);
      } else {
        this.setAuthState({
          state: "notRefetching",
          config: this.authState.config
        });
      }
    } else {
      this._logVerbose("refetching token failed");
      if (this.syncState.hasAuth()) {
        this.clearAuth();
      }
      this.setAndReportAuthFailed(this.authState.config.onAuthChange);
    }
    this._logVerbose(
      "restarting WS after auth token fetch (if currently stopped)"
    );
    this.tryRestartSocket();
  }
  scheduleTokenRefetch(token, clientClockSkewMs) {
    if (this.authState.state === "noAuth") {
      return;
    }
    const decodedToken = this.decodeToken(token);
    if (!decodedToken) {
      this.logger.error(
        "Auth token is not a valid JWT, cannot refetch the token"
      );
      return;
    }
    const { iat, exp } = decodedToken;
    if (!iat || !exp) {
      this.logger.error(
        "Auth token does not have required fields, cannot refetch the token"
      );
      return;
    }
    const fullLifetimeSeconds = exp - iat;
    if (fullLifetimeSeconds <= 2) {
      this.logger.error(
        "Auth token does not live long enough, cannot refetch the token"
      );
      return;
    }
    let tokenValiditySeconds;
    if (clientClockSkewMs !== void 0) {
      const estimatedServerNowSeconds = (Date.now() - clientClockSkewMs) / 1e3;
      tokenValiditySeconds = exp - estimatedServerNowSeconds;
      if (tokenValiditySeconds <= 0) {
        tokenValiditySeconds = 0;
      }
    } else {
      tokenValiditySeconds = fullLifetimeSeconds;
    }
    let delay = Math.min(
      MAXIMUM_REFRESH_DELAY,
      (tokenValiditySeconds - this.refreshTokenLeewaySeconds) * 1e3
    );
    if (delay <= 0) {
      this.logger.warn(
        \`Refetching auth token immediately, configured leeway \${this.refreshTokenLeewaySeconds}s is larger than the token's lifetime \${tokenValiditySeconds}s\`
      );
      delay = 0;
    }
    const refetchTokenTimeoutId = setTimeout(() => {
      this._logVerbose("running scheduled token refetch");
      void this.refetchToken();
    }, delay);
    this.setAuthState({
      state: "waitingForScheduledRefetch",
      refetchTokenTimeoutId,
      config: this.authState.config
    });
    this._logVerbose(
      \`scheduled preemptive auth token refetching in \${delay}ms\`
    );
  }
  // Protects against simultaneous calls to \`setConfig\`
  // while we're fetching a token
  async fetchTokenAndGuardAgainstRace(fetchToken, fetchArgs) {
    const originalConfigVersion = ++this.configVersion;
    this._logVerbose(
      \`fetching token with config version \${originalConfigVersion}\`
    );
    const token = await fetchToken(fetchArgs);
    if (this.configVersion !== originalConfigVersion) {
      this._logVerbose(
        \`stale config version, expected \${originalConfigVersion}, got \${this.configVersion}\`
      );
      return { isFromOutdatedConfig: true };
    }
    return { isFromOutdatedConfig: false, value: token };
  }
  stop() {
    this.resetAuthState();
    this.configVersion++;
    this._logVerbose(\`config version bumped to \${this.configVersion}\`);
  }
  setAndReportAuthFailed(onAuthChange) {
    onAuthChange(false);
    this.resetAuthState();
  }
  // The sole path to \`state === "noAuth"\`; consumers rely on this firing
  // \`notifyRefreshChange(false)\` to pair any in-flight \`(true)\`. May run
  // when refresh state is already false.
  resetAuthState() {
    this.notifyRefreshChange(false);
    this.setAuthState({ state: "noAuth" });
  }
  setAuthState(newAuth) {
    const authStateForLog = newAuth.state === "waitingForServerConfirmationOfFreshToken" ? {
      hadAuth: newAuth.hadAuth,
      state: newAuth.state,
      token: \`...\${newAuth.token.slice(-7)}\`
    } : { state: newAuth.state };
    this._logVerbose(
      \`setting auth state to \${JSON.stringify(authStateForLog)}\`
    );
    switch (newAuth.state) {
      case "waitingForScheduledRefetch":
      case "notRefetching":
      case "noAuth":
        this.tokenConfirmationAttempts = 0;
        break;
      case "waitingForServerConfirmationOfFreshToken":
      case "waitingForServerConfirmationOfCachedToken":
      case "initialRefetch":
        break;
      default: {
        newAuth;
      }
    }
    if (this.authState.state === "waitingForScheduledRefetch") {
      clearTimeout(this.authState.refetchTokenTimeoutId);
    }
    this.authState = newAuth;
  }
  decodeToken(token) {
    try {
      return jwtDecode(token);
    } catch (e) {
      this._logVerbose(
        \`Error decoding token: \${e instanceof Error ? e.message : "Unknown error"}\`
      );
      return null;
    }
  }
  _logVerbose(message) {
    this.logger.logVerbose(\`\${message} [v\${this.configVersion}]\`);
  }
};

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/metrics.js
var markNames = [
  "convexClientConstructed",
  "convexWebSocketOpen",
  "convexFirstMessageReceived"
];
function mark(name, sessionId) {
  const detail = { sessionId };
  if (typeof performance === "undefined" || !performance.mark) return;
  performance.mark(name, { detail });
}
function performanceMarkToJson(mark2) {
  let name = mark2.name.slice("convex".length);
  name = name.charAt(0).toLowerCase() + name.slice(1);
  return {
    name,
    startTime: mark2.startTime
  };
}
function getMarksReport(sessionId) {
  if (typeof performance === "undefined" || !performance.getEntriesByName) {
    return [];
  }
  const allMarks = [];
  for (const name of markNames) {
    const marks = performance.getEntriesByName(name).filter((entry) => entry.entryType === "mark").filter((mark2) => mark2.detail.sessionId === sessionId);
    allMarks.push(...marks);
  }
  return allMarks.map(performanceMarkToJson);
}

// node_modules/.pnpm/convex@1.52.0_@clerk+react@6.18.7_react-dom@19.3.0_react@19.3.0__react@19.3.0__react@19.3.0/node_modules/convex/dist/esm/browser/sync/client.js
var __defProp11 = Object.defineProperty;
var __defNormalProp10 = (obj, key, value) => key in obj ? __defProp11(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField10 = (obj, key, value) => __defNormalProp10(obj, typeof key !== "symbol" ? key + "" : key, value);
var BaseConvexClient = class {
  /**
   * @param address - The url of your Convex deployment, often provided
   * by an environment variable. E.g. \`https://small-mouse-123.convex.cloud\`.
   * @param onTransition - A callback receiving an array of query tokens
   * corresponding to query results that have changed -- additional handlers
   * can be added via \`addOnTransitionHandler\`.
   * @param options - See {@link BaseConvexClientOptions} for a full description.
   */
  constructor(address, onTransition, options) {
    __publicField10(this, "address");
    __publicField10(this, "state");
    __publicField10(this, "requestManager");
    __publicField10(this, "webSocketManager");
    __publicField10(this, "authenticationManager");
    __publicField10(this, "remoteQuerySet");
    __publicField10(this, "optimisticQueryResults");
    __publicField10(this, "_transitionHandlerCounter", 0);
    __publicField10(this, "_nextRequestId");
    __publicField10(this, "_onTransitionFns", /* @__PURE__ */ new Map());
    __publicField10(this, "_sessionId");
    __publicField10(this, "firstMessageReceived", false);
    __publicField10(this, "debug");
    __publicField10(this, "logger");
    __publicField10(this, "maxObservedTimestamp");
    __publicField10(this, "connectionStateSubscribers", /* @__PURE__ */ new Map());
    __publicField10(this, "nextConnectionStateSubscriberId", 0);
    __publicField10(this, "_lastPublishedConnectionState");
    __publicField10(this, "markConnectionStateDirty", () => {
      void Promise.resolve().then(() => {
        const curConnectionState = this.connectionState();
        if (JSON.stringify(curConnectionState) !== JSON.stringify(this._lastPublishedConnectionState)) {
          this._lastPublishedConnectionState = curConnectionState;
          for (const cb of this.connectionStateSubscribers.values()) {
            cb(curConnectionState);
          }
        }
      });
    });
    __publicField10(this, "mark", (name) => {
      if (this.debug) {
        mark(name, this.sessionId);
      }
    });
    if (typeof address === "object") {
      throw new Error(
        "Passing a ClientConfig object is no longer supported. Pass the URL of the Convex deployment as a string directly."
      );
    }
    if (options?.skipConvexDeploymentUrlCheck !== true) {
      validateDeploymentUrl(address);
    }
    options = { ...options };
    const authRefreshTokenLeewaySeconds = options.authRefreshTokenLeewaySeconds ?? 10;
    let webSocketConstructor = options.webSocketConstructor;
    if (!webSocketConstructor && typeof WebSocket === "undefined") {
      throw new Error(
        "No WebSocket global variable defined! To use Convex in an environment without WebSocket try the HTTP client: https://docs.convex.dev/api/classes/browser.ConvexHttpClient"
      );
    }
    webSocketConstructor = webSocketConstructor || WebSocket;
    this.debug = options.reportDebugInfoToConvex ?? false;
    this.address = address;
    this.logger = options.logger === false ? instantiateNoopLogger({ verbose: options.verbose ?? false }) : options.logger !== true && options.logger ? options.logger : instantiateDefaultLogger({ verbose: options.verbose ?? false });
    const i = address.search("://");
    if (i === -1) {
      throw new Error("Provided address was not an absolute URL.");
    }
    const origin = address.substring(i + 3);
    const protocol = address.substring(0, i);
    let wsProtocol;
    if (protocol === "http") {
      wsProtocol = "ws";
    } else if (protocol === "https") {
      wsProtocol = "wss";
    } else {
      throw new Error(\`Unknown parent protocol \${protocol}\`);
    }
    const wsUri = \`\${wsProtocol}://\${origin}/api/\${version}/sync\`;
    this.state = new LocalSyncState();
    this.remoteQuerySet = new RemoteQuerySet(
      (queryId) => this.state.queryPath(queryId),
      this.logger
    );
    this.requestManager = new RequestManager(
      this.logger,
      this.markConnectionStateDirty
    );
    const pauseSocket = () => {
      this.webSocketManager.pause();
      this.state.pause();
    };
    this.authenticationManager = new AuthenticationManager(
      this.state,
      {
        authenticate: (token) => {
          const message = this.state.setAuth(token);
          this.webSocketManager.sendMessage(message);
          return message.baseVersion;
        },
        stopSocket: () => this.webSocketManager.stop(),
        tryRestartSocket: () => this.webSocketManager.tryRestart(),
        pauseSocket,
        resumeSocket: () => this.webSocketManager.resume(),
        clearAuth: () => {
          this.clearAuth();
        }
      },
      {
        logger: this.logger,
        refreshTokenLeewaySeconds: authRefreshTokenLeewaySeconds,
        initialAuthTokenReuse: options.initialAuthTokenReuse ?? false
      }
    );
    this.optimisticQueryResults = new OptimisticQueryResults();
    this.addOnTransitionHandler((transition) => {
      onTransition(transition.queries.map((q) => q.token));
    });
    this._nextRequestId = 0;
    this._sessionId = newSessionId(this.logger);
    const { unsavedChangesWarning } = options;
    if (typeof window === "undefined" || typeof window.addEventListener === "undefined") {
      if (unsavedChangesWarning === true) {
        throw new Error(
          "unsavedChangesWarning requested, but window.addEventListener not found! Remove {unsavedChangesWarning: true} from Convex client options."
        );
      }
    } else if (unsavedChangesWarning !== false) {
      window.addEventListener("beforeunload", (e) => {
        if (this.requestManager.hasIncompleteRequests()) {
          e.preventDefault();
          const confirmationMessage = "Are you sure you want to leave? Your changes may not be saved.";
          (e || window.event).returnValue = confirmationMessage;
          return confirmationMessage;
        }
      });
    }
    this.webSocketManager = new WebSocketManager(
      wsUri,
      {
        onOpen: (reconnectMetadata) => {
          this.mark("convexWebSocketOpen");
          this.webSocketManager.sendMessage({
            ...reconnectMetadata,
            type: "Connect",
            sessionId: this._sessionId,
            maxObservedTimestamp: this.maxObservedTimestamp
          });
          this.remoteQuerySet = new RemoteQuerySet(
            (queryId) => this.state.queryPath(queryId),
            this.logger
          );
          const [querySetModification, authModification] = this.state.restart();
          if (authModification) {
            this.webSocketManager.sendMessage(authModification);
          }
          this.webSocketManager.sendMessage(querySetModification);
          for (const message of this.requestManager.restart()) {
            this.webSocketManager.sendMessage(message);
          }
        },
        onResume: () => {
          const [querySetModification, authModification] = this.state.resume();
          if (authModification) {
            this.webSocketManager.sendMessage(authModification);
          }
          if (querySetModification) {
            this.webSocketManager.sendMessage(querySetModification);
          }
          for (const message of this.requestManager.resume()) {
            this.webSocketManager.sendMessage(message);
          }
        },
        onMessage: (serverMessage) => {
          if (!this.firstMessageReceived) {
            this.firstMessageReceived = true;
            this.mark("convexFirstMessageReceived");
            this.reportMarks();
          }
          switch (serverMessage.type) {
            case "Transition": {
              this.observedTimestamp(serverMessage.endVersion.ts);
              this.authenticationManager.onTransition(serverMessage);
              this.remoteQuerySet.transition(serverMessage);
              this.state.transition(serverMessage);
              const completedRequests = this.requestManager.removeCompleted(
                this.remoteQuerySet.timestamp()
              );
              this.notifyOnQueryResultChanges(completedRequests);
              break;
            }
            case "MutationResponse": {
              if (serverMessage.success) {
                this.observedTimestamp(serverMessage.ts);
              }
              const completedMutationInfo = this.requestManager.onResponse(serverMessage);
              if (completedMutationInfo !== null) {
                this.notifyOnQueryResultChanges(
                  /* @__PURE__ */ new Map([
                    [
                      completedMutationInfo.requestId,
                      completedMutationInfo.result
                    ]
                  ])
                );
              }
              break;
            }
            case "ActionResponse": {
              this.requestManager.onResponse(serverMessage);
              break;
            }
            case "AuthError": {
              this.authenticationManager.onAuthError(serverMessage);
              break;
            }
            case "FatalError": {
              const error = logFatalError(this.logger, serverMessage.error);
              void this.webSocketManager.terminate();
              throw error;
            }
            default: {
              serverMessage;
            }
          }
          return {
            hasSyncedPastLastReconnect: this.hasSyncedPastLastReconnect()
          };
        },
        onServerDisconnectError: options.onServerDisconnectError
      },
      webSocketConstructor,
      this.logger,
      this.markConnectionStateDirty,
      this.debug
    );
    this.mark("convexClientConstructed");
    if (options.expectAuth) {
      pauseSocket();
    }
  }
  /**
   * Return true if there is outstanding work from prior to the time of the most recent restart.
   * This indicates that the client has not proven itself to have gotten past the issue that
   * potentially led to the restart. Use this to influence when to reset backoff after a failure.
   */
  hasSyncedPastLastReconnect() {
    const hasSyncedPastLastReconnect = this.requestManager.hasSyncedPastLastReconnect() && this.state.hasSyncedPastLastReconnect();
    return hasSyncedPastLastReconnect;
  }
  observedTimestamp(observedTs) {
    if (this.maxObservedTimestamp === void 0 || this.maxObservedTimestamp.lessThanOrEqual(observedTs)) {
      this.maxObservedTimestamp = observedTs;
    }
  }
  getMaxObservedTimestamp() {
    return this.maxObservedTimestamp;
  }
  /**
   * Compute the current query results based on the remoteQuerySet and the
   * current optimistic updates and call \`onTransition\` for all the changed
   * queries.
   *
   * @param completedMutations - A set of mutation IDs whose optimistic updates
   * are no longer needed.
   */
  notifyOnQueryResultChanges(completedRequests) {
    const remoteQueryResults = this.remoteQuerySet.remoteQueryResults();
    const queryTokenToValue = /* @__PURE__ */ new Map();
    for (const [queryId, result] of remoteQueryResults) {
      const queryToken = this.state.queryToken(queryId);
      if (queryToken !== null) {
        const query = {
          result,
          udfPath: this.state.queryPath(queryId),
          args: this.state.queryArgs(queryId)
        };
        queryTokenToValue.set(queryToken, query);
      }
    }
    const changedQueryTokens = this.optimisticQueryResults.ingestQueryResultsFromServer(
      queryTokenToValue,
      new Set(completedRequests.keys())
    );
    this.handleTransition({
      queries: changedQueryTokens.map((token) => {
        const optimisticResult = this.optimisticQueryResults.rawQueryResult(token);
        return {
          token,
          modification: {
            kind: "Updated",
            result: optimisticResult
          }
        };
      }),
      reflectedMutations: Array.from(completedRequests).map(
        ([requestId, result]) => ({
          requestId,
          result
        })
      ),
      timestamp: this.remoteQuerySet.timestamp()
    });
  }
  handleTransition(transition) {
    for (const fn of this._onTransitionFns.values()) {
      fn(transition);
    }
  }
  /**
   * Add a handler that will be called on a transition.
   *
   * Any external side effects (e.g. setting React state) should be handled here.
   *
   * @param fn
   *
   * @returns
   */
  addOnTransitionHandler(fn) {
    const id = this._transitionHandlerCounter++;
    this._onTransitionFns.set(id, fn);
    return () => this._onTransitionFns.delete(id);
  }
  /**
   * Get the current JWT auth token and decoded claims.
   */
  getCurrentAuthClaims() {
    const authToken = this.state.getAuth();
    let decoded = {};
    if (authToken && authToken.tokenType === "User") {
      try {
        decoded = authToken ? jwtDecode(authToken.value) : {};
      } catch {
        decoded = {};
      }
    } else {
      return void 0;
    }
    return { token: authToken.value, decoded };
  }
  /**
   * Set the authentication token to be used for subsequent queries and mutations.
   * \`fetchToken\` will be called automatically again if a token expires.
   * \`fetchToken\` should return \`null\` if the token cannot be retrieved, for example
   * when the user's rights were permanently revoked.
   * @param fetchToken - an async function returning the JWT-encoded OpenID Connect Identity Token
   * @param onChange - a callback that will be called when the authentication status changes
   * @param onRefreshChange - a callback called with \`true\` when the socket is paused to fetch a replacement token after a server rejection, and \`false\` when refresh completes
   */
  setAuth(fetchToken, onChange, onRefreshChange) {
    void this.authenticationManager.setConfig(
      fetchToken,
      onChange,
      onRefreshChange
    );
  }
  hasAuth() {
    return this.state.hasAuth();
  }
  /** @internal */
  setAdminAuth(value, fakeUserIdentity) {
    const message = this.state.setAdminAuth(value, fakeUserIdentity);
    this.webSocketManager.sendMessage(message);
  }
  clearAuth() {
    const message = this.state.clearAuth();
    this.webSocketManager.sendMessage(message);
  }
  /**
     * Subscribe to a query function.
     *
     * Whenever this query's result changes, the \`onTransition\` callback
     * passed into the constructor will be called.
     *
     * @param name - The name of the query.
     * @param args - An arguments object for the query. If this is omitted, the
     * arguments will be \`{}\`.
     * @param options - A {@link SubscribeOptions} options object for this query.
  
     * @returns An object containing a {@link QueryToken} corresponding to this
     * query and an \`unsubscribe\` callback.
     */
  subscribe(name, args, options) {
    const argsObject = parseArgs(args);
    const { modification, queryToken, unsubscribe } = this.state.subscribe(
      name,
      argsObject,
      options?.journal,
      options?.componentPath
    );
    if (modification !== null) {
      this.webSocketManager.sendMessage(modification);
    }
    return {
      queryToken,
      unsubscribe: () => {
        const modification2 = unsubscribe();
        if (modification2) {
          this.webSocketManager.sendMessage(modification2);
        }
      }
    };
  }
  /**
   * A query result based only on the current, local state.
   *
   * The only way this will return a value is if we're already subscribed to the
   * query or its value has been set optimistically.
   */
  localQueryResult(udfPath, args) {
    const argsObject = parseArgs(args);
    const queryToken = serializePathAndArgs(udfPath, argsObject);
    return this.optimisticQueryResults.queryResult(queryToken);
  }
  /**
   * Get query result by query token based on current, local state
   *
   * The only way this will return a value is if we're already subscribed to the
   * query or its value has been set optimistically.
   *
   * @internal
   */
  localQueryResultByToken(queryToken) {
    return this.optimisticQueryResults.queryResult(queryToken);
  }
  /**
   * Whether local query result is available for a token.
   *
   * This method does not throw if the result is an error.
   *
   * @internal
   */
  hasLocalQueryResultByToken(queryToken) {
    return this.optimisticQueryResults.hasQueryResult(queryToken);
  }
  /**
   * @internal
   */
  localQueryLogs(udfPath, args) {
    const argsObject = parseArgs(args);
    const queryToken = serializePathAndArgs(udfPath, argsObject);
    return this.optimisticQueryResults.queryLogs(queryToken);
  }
  /**
   * Retrieve the current {@link QueryJournal} for this query function.
   *
   * If we have not yet received a result for this query, this will be \`undefined\`.
   *
   * @param name - The name of the query.
   * @param args - The arguments object for this query.
   * @returns The query's {@link QueryJournal} or \`undefined\`.
   */
  queryJournal(name, args) {
    const argsObject = parseArgs(args);
    const queryToken = serializePathAndArgs(name, argsObject);
    return this.state.queryJournal(queryToken);
  }
  /**
   * Get the current {@link ConnectionState} between the client and the Convex
   * backend.
   *
   * @returns The {@link ConnectionState} with the Convex backend.
   */
  connectionState() {
    const wsConnectionState = this.webSocketManager.connectionState();
    return {
      hasInflightRequests: this.requestManager.hasInflightRequests(),
      isWebSocketConnected: wsConnectionState.isConnected,
      hasEverConnected: wsConnectionState.hasEverConnected,
      connectionCount: wsConnectionState.connectionCount,
      connectionRetries: wsConnectionState.connectionRetries,
      timeOfOldestInflightRequest: this.requestManager.timeOfOldestInflightRequest(),
      inflightMutations: this.requestManager.inflightMutations(),
      inflightActions: this.requestManager.inflightActions()
    };
  }
  /**
   * Subscribe to the {@link ConnectionState} between the client and the Convex
   * backend, calling a callback each time it changes.
   *
   * Subscribed callbacks will be called when any part of ConnectionState changes.
   * ConnectionState may grow in future versions (e.g. to provide a array of
   * inflight requests) in which case callbacks would be called more frequently.
   *
   * @returns An unsubscribe function to stop listening.
   */
  subscribeToConnectionState(cb) {
    const id = this.nextConnectionStateSubscriberId++;
    this.connectionStateSubscribers.set(id, cb);
    return () => {
      this.connectionStateSubscribers.delete(id);
    };
  }
  /**
     * Execute a mutation function.
     *
     * @param name - The name of the mutation.
     * @param args - An arguments object for the mutation. If this is omitted,
     * the arguments will be \`{}\`.
     * @param options - A {@link MutationOptions} options object for this mutation.
  
     * @returns - A promise of the mutation's result.
     */
  async mutation(name, args, options) {
    const result = await this.mutationInternal(name, args, options);
    if (!result.success) {
      if (result.errorData !== void 0) {
        throw forwardData(
          result,
          new ConvexError(
            createHybridErrorStacktrace("mutation", name, result)
          )
        );
      }
      throw new Error(createHybridErrorStacktrace("mutation", name, result));
    }
    return result.value;
  }
  /**
   * @internal
   */
  async mutationInternal(udfPath, args, options, componentPath) {
    const { mutationPromise } = this.enqueueMutation(
      udfPath,
      args,
      options,
      componentPath
    );
    return mutationPromise;
  }
  /**
   * @internal
   */
  enqueueMutation(udfPath, args, options, componentPath) {
    const mutationArgs = parseArgs(args);
    this.tryReportLongDisconnect();
    const requestId = this.nextRequestId;
    this._nextRequestId++;
    if (options !== void 0) {
      const optimisticUpdate = options.optimisticUpdate;
      if (optimisticUpdate !== void 0) {
        const wrappedUpdate = (localQueryStore) => {
          const result = optimisticUpdate(
            localQueryStore,
            mutationArgs
          );
          if (result instanceof Promise) {
            this.logger.warn(
              "Optimistic update handler returned a Promise. Optimistic updates should be synchronous."
            );
          }
        };
        const changedQueryTokens = this.optimisticQueryResults.applyOptimisticUpdate(
          wrappedUpdate,
          requestId
        );
        const changedQueries = changedQueryTokens.map((token) => {
          const localResult = this.localQueryResultByToken(token);
          return {
            token,
            modification: {
              kind: "Updated",
              result: localResult === void 0 ? void 0 : {
                success: true,
                value: localResult,
                logLines: []
              }
            }
          };
        });
        this.handleTransition({
          queries: changedQueries,
          reflectedMutations: [],
          timestamp: this.remoteQuerySet.timestamp()
        });
      }
    }
    const message = {
      type: "Mutation",
      requestId,
      udfPath,
      componentPath,
      args: [convexToJson(mutationArgs)]
    };
    const mightBeSent = this.webSocketManager.sendMessage(message);
    const mutationPromise = this.requestManager.request(message, mightBeSent);
    return {
      requestId,
      mutationPromise
    };
  }
  /**
   * Execute an action function.
   *
   * @param name - The name of the action.
   * @param args - An arguments object for the action. If this is omitted,
   * the arguments will be \`{}\`.
   * @returns A promise of the action's result.
   */
  async action(name, args) {
    const result = await this.actionInternal(name, args);
    if (!result.success) {
      if (result.errorData !== void 0) {
        throw forwardData(
          result,
          new ConvexError(createHybridErrorStacktrace("action", name, result))
        );
      }
      throw new Error(createHybridErrorStacktrace("action", name, result));
    }
    return result.value;
  }
  /**
   * @internal
   */
  async actionInternal(udfPath, args, componentPath) {
    const actionArgs = parseArgs(args);
    const requestId = this.nextRequestId;
    this._nextRequestId++;
    this.tryReportLongDisconnect();
    const message = {
      type: "Action",
      requestId,
      udfPath,
      componentPath,
      args: [convexToJson(actionArgs)]
    };
    const mightBeSent = this.webSocketManager.sendMessage(message);
    return this.requestManager.request(message, mightBeSent);
  }
  /**
   * Close any network handles associated with this client and stop all subscriptions.
   *
   * Call this method when you're done with an {@link BaseConvexClient} to
   * dispose of its sockets and resources.
   *
   * @returns A \`Promise\` fulfilled when the connection has been completely closed.
   */
  async close() {
    this.authenticationManager.stop();
    return this.webSocketManager.terminate();
  }
  /**
   * Return the address for this client, useful for creating a new client.
   *
   * Not guaranteed to match the address with which this client was constructed:
   * it may be canonicalized.
   */
  get url() {
    return this.address;
  }
  /**
   * @internal
   */
  get nextRequestId() {
    return this._nextRequestId;
  }
  /**
   * @internal
   */
  get sessionId() {
    return this._sessionId;
  }
  /**
   * Reports performance marks to the server. This should only be called when
   * we have a functional websocket.
   */
  reportMarks() {
    if (this.debug) {
      const report = getMarksReport(this.sessionId);
      this.webSocketManager.sendMessage({
        type: "Event",
        eventType: "ClientConnect",
        event: report
      });
    }
  }
  tryReportLongDisconnect() {
    if (!this.debug) {
      return;
    }
    const timeOfOldestRequest = this.connectionState().timeOfOldestInflightRequest;
    if (timeOfOldestRequest === null || Date.now() - timeOfOldestRequest.getTime() <= 60 * 1e3) {
      return;
    }
    const endpoint = \`\${this.address}/api/debug_event\`;
    fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Convex-Client": \`npm-\${version}\`
      },
      body: JSON.stringify({ event: "LongWebsocketDisconnect" })
    }).then((response) => {
      if (!response.ok) {
        this.logger.warn(
          "Analytics request failed with response:",
          response.body
        );
      }
    }).catch((error) => {
      this.logger.warn("Analytics response failed with error:", error);
    });
  }
};

// packages/backend/callback-src/runtime/turnClaim.ts
import { randomUUID } from "crypto";
var claimId;
function hasUnconfirmedClaim() {
  return claimId !== void 0;
}
async function requestTurnClaim(fields) {
  claimId ??= randomUUID();
  const reply = await callConvexWithRetry(
    "mutation",
    CLAIM_MUTATION ?? "",
    entityMutationArgs({ ...fields, claimId })
  );
  claimId = void 0;
  return reply;
}

// packages/backend/callback-src/runtime/claimGate.ts
var HAS_PENDING_CLAIM = "sessionWorkflow:hasPendingClaim";
var RECOVERY_CHECK_MS = 3e4;
var REFRESH_LEEWAY_SECONDS = 4 * 60;
var ClaimGate = class {
  constructor(isConnected) {
    this.isConnected = isConnected;
  }
  signal = "unknown";
  wakeState = { kind: "idle" };
  receive(signal) {
    this.signal = signal;
    if (signal !== "pending") return;
    if (this.wakeState.kind === "sleeping") this.wakeState.wake();
    else this.wakeState = { kind: "notified" };
  }
  shouldClaim(hasSteerAcks = false) {
    return this.signal !== "quiet" || hasSteerAcks || hasUnconfirmedClaim() || !this.isConnected();
  }
  sleep(ms) {
    if (this.wakeState.kind === "notified") {
      this.wakeState = { kind: "idle" };
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.wakeState = { kind: "idle" };
        resolve();
      };
      const timer = setTimeout(wake, ms);
      this.wakeState = { kind: "sleeping", wake };
    });
  }
};
function openClaimGate() {
  const url = CONVEX_URL;
  if (!url || typeof WebSocket === "undefined") {
    return new ClaimGate(() => false);
  }
  const target2 = entityMutationArgs({});
  const connect = () => {
    const client2 = new BaseConvexClient(
      url,
      () => gate.receive(readClaimSignal(client2, target2)),
      {
        skipConvexDeploymentUrlCheck: true,
        unsavedChangesWarning: false,
        logger: false,
        authRefreshTokenLeewaySeconds: REFRESH_LEEWAY_SECONDS
      }
    );
    client2.setAuth(
      ({ forceRefreshToken }) => currentVmToken(forceRefreshToken),
      () => {
      }
    );
    client2.subscribe(HAS_PENDING_CLAIM, target2);
    return client2;
  };
  const isLive = () => client.connectionState().isWebSocketConnected && Number(client.getCurrentAuthClaims()?.decoded.exp) * 1e3 > Date.now();
  const gate = new ClaimGate(isLive);
  let client = connect();
  setInterval(async () => {
    if (isLive()) return;
    const token = await currentVmToken();
    if (token === client.getCurrentAuthClaims()?.token) return;
    void client.close();
    gate.receive("unknown");
    client = connect();
  }, RECOVERY_CHECK_MS);
  return gate;
}
function readClaimSignal(client, target2) {
  try {
    const pending = client.localQueryResult(HAS_PENDING_CLAIM, target2);
    if (pending === void 0) return "unknown";
    return pending === false ? "quiet" : "pending";
  } catch (error) {
    log("claim signal failed, polling instead: " + String(error));
    return "unknown";
  }
}

// packages/backend/callback-src/runtime/daemonSupervisor.ts
var DaemonSupervisor = class {
  active = { phase: "idle" };
  pendingClaimValue = null;
  claimInFlight = false;
  shutdown = "active";
  get phase() {
    return this.active.phase;
  }
  get currentTurn() {
    switch (this.active.phase) {
      case "running":
      case "starting":
      case "cancelling":
      case "finalizing":
        return this.active.turn;
      case "idle":
      case "opening_synthetic":
        return null;
    }
  }
  get pendingClaim() {
    return this.pendingClaimValue;
  }
  get isStopping() {
    return this.shutdown === "stopping";
  }
  get isCancellationInFlight() {
    return this.active.phase === "cancelling";
  }
  get hasWork() {
    return this.active.phase !== "idle" || this.pendingClaimValue !== null || this.claimInFlight;
  }
  async whileClaiming(claim) {
    this.claimInFlight = true;
    try {
      await claim();
    } finally {
      this.claimInFlight = false;
    }
  }
  beginSyntheticOpen() {
    if (this.active.phase !== "idle") return false;
    this.active = { phase: "opening_synthetic" };
    return true;
  }
  abandonSyntheticOpen() {
    if (this.active.phase === "opening_synthetic") {
      this.active = { phase: "idle" };
    }
  }
  parkClaim(claim) {
    if (this.pendingClaimValue !== null) return false;
    this.pendingClaimValue = claim;
    return true;
  }
  takeClaim() {
    const claim = this.pendingClaimValue;
    this.pendingClaimValue = null;
    return claim;
  }
  startTurn(turn) {
    if (this.active.phase !== "idle" && this.active.phase !== "opening_synthetic") {
      return false;
    }
    this.active = { phase: "running", turn };
    return true;
  }
  beginStarting(turn) {
    if (this.active.phase !== "idle") return false;
    this.active = { phase: "starting", turn };
    return true;
  }
  markRunning(turn) {
    if (this.active.phase !== "starting") return false;
    this.active = { phase: "running", turn };
    return true;
  }
  beginCancellation() {
    if (this.active.phase !== "running") return false;
    this.active = { phase: "cancelling", turn: this.active.turn };
    return true;
  }
  beginFinalizing() {
    if (this.active.phase !== "running") return false;
    this.active = { phase: "finalizing", turn: this.active.turn };
    return true;
  }
  settleTurn() {
    if (this.active.phase !== "opening_synthetic") {
      this.active = { phase: "idle" };
    }
  }
  noticeRefresh() {
    if (this.shutdown === "active") this.shutdown = "refresh_pending";
  }
  stop() {
    this.shutdown = "stopping";
  }
  decideRefresh(input) {
    if (this.shutdown === "stopping") return { action: "exit" };
    if (this.shutdown !== "refresh_pending") return { action: "continue" };
    if (input.watchedTurnActive) {
      return { action: "defer", blocker: "watched turn" };
    }
    if (this.active.phase === "opening_synthetic") {
      return { action: "defer", blocker: "synthetic turn opening" };
    }
    if (this.active.phase !== "idle") {
      return { action: "defer", blocker: this.active.phase };
    }
    if (this.pendingClaimValue !== null) {
      return { action: "defer", blocker: "claimed turn" };
    }
    if (input.backgroundAgentCount > 0) {
      return { action: "defer", blocker: "background agent" };
    }
    if (input.sdkMessagePending) {
      return { action: "defer", blocker: "queued SDK message" };
    }
    return { action: "exit" };
  }
};

// packages/backend/callback-src/parse/claudeGoal.ts
var GOAL_SET_PREFIX = "Goal set: ";
var GOAL_CLEARED_PREFIX = "Goal cleared: ";
var NO_GOAL_SET = "No goal set";
var GOAL_ACTIVE = /^Goal active: ([\\s\\S]+?) \\((?:not yet evaluated|(\\d+) turns?)\\)/;
var STOP_HOOK_FEEDBACK_PREFIX = "Stop hook feedback:\\n[";
var UNRECOVERABLE_CLEAR_PREFIX = "Goal cleared after an unrecoverable error";
var FEEDBACK_CONDITION_LIMIT = 500;
var LAST_CHECK_LIMIT = 500;
function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  let text = "";
  for (const part of content) {
    if (typeof part === "object" && part !== null && !Array.isArray(part) && part.type === "text" && typeof part.text === "string") {
      text += part.text;
    }
  }
  return text;
}
function isRootFrame(message) {
  const parent = message.parent_tool_use_id;
  return parent === void 0 || parent === null;
}
function assistantModel(message) {
  const inner = message.message;
  if (!isJsonObject(inner)) {
    return void 0;
  }
  return typeof inner.model === "string" ? inner.model : void 0;
}
function messageContent(message) {
  const inner = message.message;
  if (!isJsonObject(inner)) {
    return void 0;
  }
  return inner.content;
}
function isGoalWorkFrame(message) {
  if (message.type !== "assistant" || !isRootFrame(message)) return false;
  const model = assistantModel(message);
  return model !== void 0 && model !== "<synthetic>";
}
function stopHookReason(text, objective) {
  if (!text.startsWith(STOP_HOOK_FEEDBACK_PREFIX)) return void 0;
  const rest = text.slice(STOP_HOOK_FEEDBACK_PREFIX.length);
  const full = objective + "]: ";
  if (rest.startsWith(full)) return rest.slice(full.length).trim();
  if (objective.length <= FEEDBACK_CONDITION_LIMIT) return void 0;
  const head = objective.slice(0, FEEDBACK_CONDITION_LIMIT - 100);
  if (!rest.startsWith(head)) return void 0;
  const end = rest.indexOf("]: ", head.length);
  return end === -1 ? void 0 : rest.slice(end + 3).trim();
}
function nextClaudeGoal(current, message) {
  if (!isRootFrame(message)) return void 0;
  if (message.type === "assistant") {
    if (assistantModel(message) !== "<synthetic>") return void 0;
    const text = textOf(messageContent(message)).trim();
    if (text.startsWith(GOAL_SET_PREFIX)) {
      const objective2 = text.slice(GOAL_SET_PREFIX.length).trim();
      return objective2 ? { objective: objective2, status: "active", checks: 0 } : void 0;
    }
    if (text.startsWith(GOAL_CLEARED_PREFIX)) return null;
    if (text === NO_GOAL_SET || text.startsWith(NO_GOAL_SET + ". ")) {
      return null;
    }
    const active = GOAL_ACTIVE.exec(text);
    const objective = active?.[1];
    if (objective === void 0) return void 0;
    const sameGoal2 = current?.objective === objective;
    return {
      objective,
      status: "active",
      checks: Number(active?.[2] ?? 0),
      ...sameGoal2 && current?.lastCheck !== void 0 ? { lastCheck: current.lastCheck } : {}
    };
  }
  if (message.type === "system" && message.subtype === "informational") {
    const content = message.content;
    return typeof content === "string" && content.startsWith(UNRECOVERABLE_CLEAR_PREFIX) ? null : void 0;
  }
  if (message.type === "user" && message.isSynthetic === true && current?.status === "active") {
    const reason = stopHookReason(
      textOf(messageContent(message)),
      current.objective
    );
    if (reason === void 0) return void 0;
    return {
      ...current,
      checks: current.checks + 1,
      ...reason ? { lastCheck: reason.slice(0, LAST_CHECK_LIMIT) } : {}
    };
  }
  return void 0;
}
function goalAfterTurn(current, turn) {
  if (current?.status !== "active" || !turn.modelWorked || !turn.endedCleanly || turn.backgroundWorkRunning) {
    return current;
  }
  return {
    objective: current.objective,
    status: "complete",
    checks: current.checks
  };
}
function isCleanTurnEnd(result) {
  if (result.type !== "result") return false;
  if (result.subtype !== "success" || result.is_error === true) return false;
  const reason = result.terminal_reason;
  return reason === void 0 || reason === null || reason === "completed";
}
function sameGoal(a, b) {
  if (a === null || b === null) return a === b;
  return a.objective === b.objective && a.status === b.status && a.checks === b.checks && a.lastCheck === b.lastCheck;
}

// packages/backend/callback-src/providers/claudeGoalSync.ts
var goal;
var modelWorkedThisTurn = false;
var backgroundTaskCount = 0;
function createGoalWriter(persist, retry) {
  let state = { phase: "idle" };
  async function write(value) {
    state = { phase: "writing", desired: value };
    try {
      await persist(value);
    } catch {
      state = { phase: "retry", desired: state.desired };
      retry(() => {
        if (state.phase === "retry") void write(state.desired);
      });
      return;
    }
    if (!sameGoal(value, state.desired)) {
      void write(state.desired);
    } else {
      state = { phase: "idle", acknowledged: value };
    }
  }
  return (desired) => {
    if (state.phase !== "idle") {
      state.desired = desired;
    } else if (state.acknowledged === void 0 || !sameGoal(state.acknowledged, desired)) {
      void write(desired);
    }
  };
}
function goalJson(value) {
  if (value === null) return null;
  return {
    objective: value.objective,
    status: value.status,
    checks: value.checks,
    ...value.lastCheck === void 0 ? {} : { lastCheck: value.lastCheck }
  };
}
var persistGoal = createGoalWriter(
  async (value) => {
    if (!UPDATE_GOAL_MUTATION) return;
    const args = buildEntityMutationArgs(ENTITY_ID_FIELD, ENTITY_ID, {
      goal: goalJson(value)
    });
    await callConvexWithRetry("mutation", UPDATE_GOAL_MUTATION, args);
  },
  (resume) => {
    log("daemon: retrying latest goal after sync failure");
    setTimeout(resume, 1e4).unref();
  }
);
function setGoal(next) {
  if (goal !== void 0 && sameGoal(goal, next)) return;
  goal = next;
  if (!UPDATE_GOAL_MUTATION) return;
  log("daemon: goal " + (next === null ? "cleared" : next.status));
  persistGoal(next);
}
function trackClaudeGoalFrame(message) {
  if (message.type === "system" && message.subtype === "background_tasks_changed" && Array.isArray(message.tasks)) {
    backgroundTaskCount = message.tasks.length;
  }
  if (isGoalWorkFrame(message)) modelWorkedThisTurn = true;
  const next = nextClaudeGoal(goal ?? null, message);
  if (next !== void 0) setGoal(next);
  if (message.type !== "result" || isZeroWorkTaskNotificationResult(message)) {
    return;
  }
  const current = goal ?? null;
  const after = goalAfterTurn(current, {
    modelWorked: modelWorkedThisTurn,
    endedCleanly: isCleanTurnEnd(message),
    backgroundWorkRunning: backgroundTaskCount > 0
  });
  if (after !== current) setGoal(after);
  modelWorkedThisTurn = false;
}

// packages/backend/callback-src/providers/claudeSdkDaemon.ts
var daemonPaths = resolveDaemonPaths();
var IDLE_EXIT_MS = DAEMON_CLAIM_POLL_TIMING.idleExitMs;
var PROMPT_POLL_INTERVAL_MS = DAEMON_CLAIM_POLL_TIMING.fastPollIntervalMs;
var WATCHDOG_TICK_MS = 5e3;
var CANCEL_SETTLE_TIMEOUT_MS = 3e4;
var turnActive = false;
var turnStartedAtMs = 0;
var lastMessageAtMs = 0;
var supervisor = new DaemonSupervisor();
var callbackRefreshDeferralLogged = false;
var lastIdleActivityAtMs = Date.now();
var agentTurnOutput = "";
var agentTurnStartedAt = 0;
var sawFirstMessageThisTurn = { value: false };
var sawAssistantThisTurn = { value: false };
var turnCancelRequestedAtMs = 0;
var recognisedSubagentToolUseIds = /* @__PURE__ */ new Set();
var settledSubagentToolUseIds = /* @__PURE__ */ new Set();
var unsettledBackgroundAgents = /* @__PURE__ */ new Map();
var pendingAgentStops = /* @__PURE__ */ new Set();
var currentAgentRunner = null;
var usageRefreshInFlight = false;
var wakeIdlePump = null;
function beginWatchedTurn() {
  turnActive = true;
  turnStartedAtMs = Date.now();
  lastMessageAtMs = turnStartedAtMs;
}
function noteWatchedMessage() {
  lastMessageAtMs = Date.now();
}
function endWatchedTurn() {
  turnActive = false;
}
async function failTurnAndExit(error) {
  log("daemon: failing turn \\u2014 " + error);
  persistTurnWork();
  try {
    await postClaimedTurnFailureCompletion({
      error,
      activityLog: serializeSteps(callbackState.accumulatedSteps)
    });
  } catch {
  }
  cleanOwnedMarkers(daemonPaths);
  await stopStreamingLoops();
  process.exit(1);
}
async function exitWithoutCompletion(reason) {
  log("daemon: exiting without completion \\u2014 " + reason);
  persistTurnWork();
  cleanOwnedMarkers(daemonPaths);
  await stopStreamingLoops();
}
function startTurnWatchdog() {
  const timer = setInterval(() => {
    const now = Date.now();
    if (supervisor.isCancellationInFlight) {
      if (now - turnCancelRequestedAtMs > CANCEL_SETTLE_TIMEOUT_MS) {
        log("daemon: cancelled turn did not settle in time \\u2014 exiting");
        persistTurnWork();
        process.exit(1);
      }
      return;
    }
    if (!turnActive) return;
    if (callbackState.awaitingQuestionAnswer) {
      turnStartedAtMs = now;
      lastMessageAtMs = now;
      return;
    }
    if (callbackState.inFlightToolUses > 0) {
      lastMessageAtMs = now;
    }
    if (now - turnStartedAtMs > MAX_TOTAL_RUNTIME_MS) {
      turnActive = false;
      if (supervisor.currentTurn?.kind === "synthetic") {
        void failSyntheticTurn(
          TURN_MAX_RUNTIME_ERROR
        );
      } else {
        void failTurnAndExit(
          TURN_MAX_RUNTIME_ERROR
        );
      }
    } else if (now - lastMessageAtMs > NO_MESSAGE_TIMEOUT_MS) {
      turnActive = false;
      if (supervisor.currentTurn?.kind === "synthetic") {
        void failSyntheticTurn(
          "The assistant stopped responding. Please try again."
        );
      } else {
        void failTurnAndExit(
          "The assistant stopped responding. Please try again."
        );
      }
    }
  }, WATCHDOG_TICK_MS);
  timer.unref?.();
}
function createPromptStream() {
  const queue = [];
  let notify = null;
  const push = (text, priority) => {
    queue.push({
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
      session_id: callbackState.activeClaudeSessionId || "",
      ...priority ? { priority } : {}
    });
    const resume = notify;
    notify = null;
    if (resume) resume();
  };
  const iterable = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          while (queue.length === 0) {
            await new Promise((resolve) => {
              notify = resolve;
            });
          }
          const value = queue.shift();
          if (value === void 0) {
            return { value: void 0, done: true };
          }
          return { value, done: false };
        }
      };
    }
  };
  return { push, iterable };
}
function resetTurnState() {
  resetDaemonTurnStreamingState();
  callbackState.awaitingQuestionAnswer = false;
}
async function finalizeTurn(output, readUsage) {
  await drainStreamingAndCompleteSteps();
  const resultEvent = extractResultEvent(output);
  const activityLog = serializeFinalSteps(
    callbackState.accumulatedSteps,
    resultEvent?.result ?? ""
  );
  const success = resultEvent ? !resultEvent.isError : false;
  const completionArgs = buildTurnCompletionPayload({
    success,
    result: resultEvent?.result ?? callbackState.rawOutput,
    error: resultEvent?.isError ? resultEvent.result : null,
    activityLog,
    resultEvent
  });
  appendClaimedTurnCompletion(completionArgs);
  if (await reconcileStreamingAndPersist()) return;
  const completionSentAt = Date.now();
  await deliverCompletionWithMedia(completionArgs);
  finishClaimedTurn();
  log(
    "daemon: turn finalized success=" + success + " steps=" + activityLog.length + " (completion mutation " + (Date.now() - completionSentAt) + "ms)"
  );
  const bookkeepingAt = Date.now();
  syncClaudeStateToPersist("daemon-turn");
  void captureAndReportClaudeUsage({
    readUsage,
    error: resultEvent?.isError ? resultEvent.result : void 0
  });
  log(
    "daemon: post-turn bookkeeping took " + (Date.now() - bookkeepingAt) + "ms"
  );
}
function readSyntheticTurnMessageId(result) {
  const payload = unwrapConvexMutationPayload(result);
  if (!payload) return null;
  const messageId = payload.messageId;
  return typeof messageId === "string" ? messageId : null;
}
function recogniseSubagentToolUses(message) {
  if (message.type !== "assistant") {
    return;
  }
  const nested = message.message;
  if (!isJsonObject(nested)) {
    return;
  }
  const content = nested.content;
  if (!Array.isArray(content)) {
    return;
  }
  for (const block of content) {
    if (!isJsonObject(block)) {
      continue;
    }
    if (block.type !== "tool_use") {
      continue;
    }
    const name = block.name;
    if (name !== "Agent" && name !== "Task") {
      continue;
    }
    const id = block.id;
    if (typeof id === "string" && id.trim()) {
      recognisedSubagentToolUseIds.add(id.trim());
    }
  }
}
function shouldDropSubagentMessage(message) {
  const parentId = trimmedString(message.parent_tool_use_id) ?? null;
  if (parentId === null) {
    return false;
  }
  return settledSubagentToolUseIds.has(parentId);
}
function shouldMintSyntheticTurn(message) {
  if (message.type === "assistant" || message.type === "stream_event") {
    return true;
  }
  const parentId = trimmedString(message.parent_tool_use_id) ?? null;
  if (parentId === null) {
    return false;
  }
  return recognisedSubagentToolUseIds.has(parentId);
}
function completeSubtaskStep(toolUseId) {
  for (const step of callbackState.accumulatedSteps) {
    if (step.type === "subtask" && step.toolUseId === toolUseId) {
      step.status = "complete";
    }
  }
}
function settleSubagent(toolUseId, terminalStatus) {
  settledSubagentToolUseIds.add(toolUseId);
  const entry = unsettledBackgroundAgents.get(toolUseId);
  unsettledBackgroundAgents.delete(toolUseId);
  completeSubtaskStep(toolUseId);
  if (entry) {
    void syncBackgroundAgentsToConvex([
      {
        ...entry,
        status: terminalStatus,
        settledAt: Date.now()
      }
    ]);
  }
}
function toConvexBackgroundAgent(entry) {
  const payload = {
    toolUseId: entry.toolUseId,
    status: entry.status,
    startedAt: entry.startedAt
  };
  if (entry.taskId) {
    payload.taskId = entry.taskId;
  }
  if (entry.description) {
    payload.description = entry.description;
  }
  if (entry.backgrounded === true) {
    payload.backgrounded = true;
  }
  if (entry.settledAt !== void 0) {
    payload.settledAt = entry.settledAt;
  }
  return payload;
}
async function syncBackgroundAgentsToConvex(agents) {
  if (agents.length === 0) {
    return;
  }
  try {
    await callConvexWithRetry(
      "mutation",
      UPDATE_BACKGROUND_AGENTS_MUTATION ?? "",
      entityMutationArgs({
        agents: agents.map(toConvexBackgroundAgent)
      })
    );
  } catch {
  }
}
var harnessCatalogReportStarted = false;
var CATALOG_MAX_COMMANDS = 100;
var CATALOG_MAX_NAME_LENGTH = 100;
var CATALOG_MAX_DESCRIPTION_LENGTH = 2e3;
var CATALOG_MAX_ARGUMENT_HINT_LENGTH = 400;
function collectLocalCommandNames() {
  const names = /* @__PURE__ */ new Set();
  for (const root of [WORK_DIR, homedir()]) {
    try {
      for (const entry of readdirSync4(root + "/.claude/skills", {
        withFileTypes: true
      })) {
        if (entry.isDirectory()) names.add(entry.name);
      }
    } catch {
    }
    try {
      for (const entry of readdirSync4(root + "/.claude/commands", {
        withFileTypes: true
      })) {
        if (entry.isFile() && entry.name.endsWith(".md")) {
          names.add(entry.name.slice(0, -".md".length));
        }
      }
    } catch {
    }
  }
  return names;
}
function catalogDescription(description) {
  const firstLine = description.split("\\n").map((line) => line.trim()).find((line) => line.length > 0);
  return (firstLine ?? "").slice(0, CATALOG_MAX_DESCRIPTION_LENGTH);
}
async function reportHarnessSkillCatalog(cliVersion, query) {
  try {
    if (!HARNESS_CATALOG_TOKEN) return;
    if (typeof query.initializationResult !== "function") {
      log("daemon: initializationResult unavailable \\u2014 skipping skill report");
      return;
    }
    const init = await query.initializationResult();
    const localNames = collectLocalCommandNames();
    const commands = [];
    for (const command of init.commands) {
      if (localNames.has(command.name)) continue;
      if (command.name.length === 0) continue;
      if (command.name.length > CATALOG_MAX_NAME_LENGTH) continue;
      const argumentHint = (command.argumentHint ?? "").slice(
        0,
        CATALOG_MAX_ARGUMENT_HINT_LENGTH
      );
      commands.push({
        name: command.name,
        description: catalogDescription(command.description),
        ...argumentHint ? { argumentHint } : {}
      });
    }
    if (commands.length === 0) return;
    if (commands.length > CATALOG_MAX_COMMANDS) {
      log(
        "daemon: harness skill report truncated from " + commands.length + " to " + CATALOG_MAX_COMMANDS + " commands"
      );
      commands.length = CATALOG_MAX_COMMANDS;
    }
    await callHarnessSkillCatalogReport("claude", cliVersion, commands);
    log(
      "daemon: reported " + commands.length + " built-in skills from CLI " + cliVersion
    );
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    log("daemon: harness skill report failed \\u2014 " + messageText);
  }
}
function noteHarnessInitMessage(message, query) {
  if (harnessCatalogReportStarted) return;
  if (message.type !== "system" || message.subtype !== "init") return;
  const cliVersion = trimmedString(message.claude_code_version);
  if (!cliVersion) return;
  harnessCatalogReportStarted = true;
  void reportHarnessSkillCatalog(cliVersion, query);
}
function findAgentByTaskId(taskId) {
  for (const entry of unsettledBackgroundAgents.values()) {
    if (entry.taskId === taskId) {
      return entry;
    }
  }
  return void 0;
}
function markAgentsBackgrounded(taskIds) {
  const patches = [];
  for (const taskId of taskIds) {
    const entry = findAgentByTaskId(taskId);
    if (!entry || entry.backgrounded === true) {
      continue;
    }
    entry.backgrounded = true;
    patches.push({ ...entry });
  }
  if (patches.length > 0) {
    void syncBackgroundAgentsToConvex(patches);
  }
}
async function dispatchPendingAgentStops(agentRunner) {
  const pendingStops = [];
  pendingAgentStops.forEach((toolUseId) => {
    pendingStops.push(toolUseId);
  });
  for (const toolUseId of pendingStops) {
    const entry = unsettledBackgroundAgents.get(toolUseId);
    if (!entry?.taskId) {
      continue;
    }
    pendingAgentStops.delete(toolUseId);
    try {
      await agentRunner.stopTask(entry.taskId);
      log("daemon: stopTask dispatched taskId=" + entry.taskId);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      log("daemon: stopTask failed \\u2014 " + messageText);
      pendingAgentStops.add(toolUseId);
    }
  }
}
function handleBackgroundTasksChanged(message) {
  if (message.type !== "system" || message.subtype !== "background_tasks_changed") {
    return;
  }
  const tasksField = message.tasks;
  if (!Array.isArray(tasksField)) {
    return;
  }
  const taskIds = [];
  for (const task of tasksField) {
    if (!isJsonObject(task)) {
      continue;
    }
    const taskIdField = task.task_id;
    const taskId = typeof taskIdField === "string" && taskIdField.trim() ? taskIdField.trim() : void 0;
    if (taskId) {
      taskIds.push(taskId);
    }
  }
  markAgentsBackgrounded(taskIds);
}
function handleSystemTaskMessage(message) {
  if (message.type !== "system") {
    return;
  }
  const subtype = message.subtype;
  if (typeof subtype !== "string") {
    return;
  }
  const toolUseId = trimmedString(message.tool_use_id);
  if (subtype === "task_started" && toolUseId) {
    if (trimmedString(message.task_type) === "local_bash") {
      return;
    }
    const entry = {
      toolUseId,
      taskId: trimmedString(message.task_id),
      description: trimmedString(message.description),
      status: "running",
      startedAt: Date.now()
    };
    unsettledBackgroundAgents.set(toolUseId, entry);
    void syncBackgroundAgentsToConvex([entry]);
    if (currentAgentRunner) {
      void dispatchPendingAgentStops(currentAgentRunner);
    }
    return;
  }
  if ((subtype === "task_updated" || subtype === "task_notification") && toolUseId) {
    const status = trimmedString(message.status);
    const terminal = status === "completed" || status === "failed" || status === "killed" || status === "stopped" || subtype === "task_notification";
    if (terminal) {
      settleSubagent(toolUseId, status ?? "completed");
    }
  }
}
async function failSyntheticTurn(error) {
  const turn = supervisor.currentTurn;
  if (turn?.kind !== "synthetic") {
    return;
  }
  log("daemon: failing synthetic turn \\u2014 " + error);
  const messageId = turn.messageId;
  persistTurnWork();
  try {
    await drainStreamingAndCompleteSteps();
    const completionArgs = entityMutationArgs({
      messageId,
      success: false,
      result: null,
      error,
      activityLog: serializeSteps(callbackState.accumulatedSteps)
    });
    appendCurrentTurnLease(completionArgs);
    await sendTurnCompletion(
      COMPLETE_SYNTHETIC_TURN_MUTATION ?? "",
      completionArgs
    );
  } catch {
  }
  endWatchedTurn();
  resetTurnState();
  endTurnOwnership();
  supervisor.settleTurn();
  agentTurnOutput = "";
}
async function ensureSyntheticTurn() {
  if (!supervisor.beginSyntheticOpen()) return;
  try {
    const result = await callConvexWithRetry(
      "mutation",
      OPEN_SYNTHETIC_TURN_MUTATION ?? "",
      entityMutationArgs({ model: MODEL })
    );
    const messageId = readSyntheticTurnMessageId(result);
    const syntheticLease = readTurnLeaseIdentity(result);
    if (messageId === null || syntheticLease === null) {
      log("daemon: openSyntheticTurn returned no messageId or lease");
      return;
    }
    resetTurnState();
    beginTurnOwnership("provider", syntheticLease);
    beginTurnCheckpoint();
    if (!supervisor.startTurn({ kind: "synthetic", messageId })) {
      log("daemon: synthetic turn opened after lifecycle moved; ignoring");
      endTurnOwnership();
      return;
    }
    agentTurnStartedAt = Date.now();
    sawFirstMessageThisTurn = { value: false };
    sawAssistantThisTurn = { value: false };
    callbackState.activeAttemptStartedAt = agentTurnStartedAt;
    beginWatchedTurn();
    log("daemon: synthetic turn opened messageId=" + messageId);
  } finally {
    supervisor.abandonSyntheticOpen();
  }
}
async function finalizeSyntheticTurn(output) {
  const turn = supervisor.currentTurn;
  if (turn?.kind !== "synthetic") {
    return;
  }
  supervisor.beginFinalizing();
  const messageId = turn.messageId;
  await drainStreamingAndCompleteSteps();
  const resultEvent = extractResultEvent(output);
  const activityLog = serializeFinalSteps(
    callbackState.accumulatedSteps,
    resultEvent?.result ?? ""
  );
  const success = resultEvent ? !resultEvent.isError : false;
  const completionArgs = entityMutationArgs({
    messageId,
    success,
    result: resultEvent?.result ?? callbackState.rawOutput,
    error: resultEvent?.isError ? resultEvent.result : null,
    activityLog
  });
  if (callbackState.pendingQuestionData) {
    completionArgs.pendingQuestion = callbackState.pendingQuestionData;
  }
  appendCurrentTurnLease(completionArgs);
  persistTurnWork();
  await sendTurnCompletion(
    COMPLETE_SYNTHETIC_TURN_MUTATION ?? "",
    completionArgs
  );
  await uploadAndAttachSandboxMedia({ messageId });
  syncClaudeStateToPersist("daemon-synthetic-turn");
  endWatchedTurn();
  resetTurnState();
  endTurnOwnership();
  supervisor.settleTurn();
  agentTurnOutput = "";
  log("daemon: synthetic turn finalized success=" + success);
}
async function startRealAgentTurn(turn, agentRunner) {
  resetTurnState();
  if (!supervisor.startTurn({ kind: "real" })) {
    log("daemon: claimed turn could not enter running state");
    return;
  }
  startClaimedTurn(turn);
  agentTurnStartedAt = Date.now();
  sawFirstMessageThisTurn = { value: false };
  sawAssistantThisTurn = { value: false };
  beginWatchedTurn();
  await agentRunner.setPermissionMode("default");
  agentRunner.push(withContextLossNotice(turn.prompt));
  callbackState.activeAttemptStartedAt = agentTurnStartedAt;
  agentTurnOutput = "";
  log("daemon: real turn started");
}
function handleCancelRequested(agentRunner) {
  if (supervisor.currentTurn === null) {
    log("daemon: cancelRequested with no active turn \\u2014 ignored");
    return;
  }
  if (!supervisor.beginCancellation()) return;
  turnCancelRequestedAtMs = Date.now();
  endWatchedTurn();
  log("daemon: cancel requested \\u2014 interrupting in-flight turn");
  void agentRunner.interrupt().catch((error) => {
    const messageText = error instanceof Error ? error.message : String(error);
    log("daemon: interrupt failed \\u2014 " + messageText);
  });
}
function canTakeSteer() {
  return supervisor.phase === "running" && supervisor.currentTurn?.kind === "real" && !callbackState.awaitingQuestionAnswer;
}
async function claimAndRoute(agentRunner, steerArgs) {
  const acceptTurn = supervisor.phase === "idle" && supervisor.pendingClaim === null;
  const claimed = await requestTurnClaim({
    model: MODEL,
    acceptTurn,
    ...steerArgs
  });
  confirmSteerAcks(steerArgs);
  const stopIds = readStopTaskToolUseIds(claimed);
  for (const toolUseId of stopIds) {
    pendingAgentStops.add(toolUseId);
  }
  if (readCancelRequested(claimed)) {
    handleCancelRequested(agentRunner);
  }
  await deliverSteers(readSteers(claimed), async (text) => {
    if (!canTakeSteer()) return false;
    agentRunner.push(text, "next");
    return true;
  });
  if (readUsageRefreshRequested(claimed) && !usageRefreshInFlight) {
    usageRefreshInFlight = true;
    log("daemon: usage refresh requested \\u2014 reading SDK plan usage");
    const report = captureAndReportClaudeUsage({
      readUsage: agentRunner.readUsage,
      force: true
    });
    void report.finally(() => {
      usageRefreshInFlight = false;
    });
  }
  const turn = readClaimedTurn(claimed);
  if (turn !== null) {
    await materializeTurnAttachments(turn);
    lastIdleActivityAtMs = Date.now();
    const routed = routeClaimedTurn({
      turn,
      hasActiveRealTurn: supervisor.currentTurn?.kind === "real",
      isCancellationInFlight: supervisor.isCancellationInFlight,
      park: () => supervisor.parkClaim(turn),
      logPrefix: "daemon"
    });
    if (routed === "parked") wakeIdlePump?.();
  }
}
function startClaimWatcher(agentRunner) {
  const claimGate = openClaimGate();
  void (async () => {
    while (!supervisor.isStopping) {
      if (callbackScriptWentStale()) {
        supervisor.noticeRefresh();
      }
      const refreshDecision = supervisor.decideRefresh({
        watchedTurnActive: turnActive,
        backgroundAgentCount: unsettledBackgroundAgents.size,
        sdkMessagePending: agentRunner.hasPending()
      });
      if (refreshDecision.action === "defer") {
        if (!callbackRefreshDeferralLogged) {
          log(
            "daemon: callback script updated on disk \\u2014 deferring respawn until active work settles (" + refreshDecision.blocker + ")"
          );
          callbackRefreshDeferralLogged = true;
        }
        await sleep(PROMPT_POLL_INTERVAL_MS);
        continue;
      }
      if (refreshDecision.action === "exit") {
        log("daemon: callback script updated on disk \\u2014 exiting for respawn");
        supervisor.stop();
        process.exit(0);
      }
      const steerArgs = steerClaimArgs(canTakeSteer());
      const claimIsDue = claimGate.shouldClaim(steerArgs.steerAcks !== void 0);
      try {
        if (claimIsDue) {
          await supervisor.whileClaiming(
            () => claimAndRoute(agentRunner, steerArgs)
          );
        }
        await dispatchPendingAgentStops(agentRunner);
      } catch {
      }
      await claimGate.sleep(
        selectClaimPollIntervalMs({
          busy: supervisor.hasWork,
          lastIdleActivityAtMs
        })
      );
    }
  })();
}
async function runDaemonMessagePump(agentRunner) {
  while (!supervisor.isStopping) {
    if (supervisor.currentTurn === null && supervisor.pendingClaim !== null) {
      const turn = supervisor.takeClaim();
      if (turn === null) continue;
      await startRealAgentTurn(turn, agentRunner);
      continue;
    }
    if (!supervisor.hasWork && unsettledBackgroundAgents.size === 0 && Date.now() - lastIdleActivityAtMs > IDLE_EXIT_MS) {
      log("daemon: idle timeout \\u2014 exiting");
      return;
    }
    if (supervisor.currentTurn === null && !agentRunner.hasPending()) {
      await new Promise((resolve) => {
        wakeIdlePump = resolve;
        setTimeout(resolve, PROMPT_POLL_INTERVAL_MS);
      });
      wakeIdlePump = null;
      continue;
    }
    const message = await agentRunner.waitMessage();
    if (message === null) {
      if (supervisor.isCancellationInFlight) {
        await exitWithoutCompletion("pump ended while a cancel was settling");
        return;
      }
      if (turnActive) {
        if (supervisor.currentTurn?.kind === "synthetic") {
          await failSyntheticTurn(
            "The assistant ended without a reply. Please try again."
          );
        } else {
          await failTurnAndExit(
            "The assistant ended without a reply. Please try again."
          );
        }
      }
      return;
    }
    lastIdleActivityAtMs = Date.now();
    if (shouldDropSubagentMessage(message)) {
      const messageType = typeof message.type === "string" ? message.type : "?";
      log("daemon: dropped settled subagent message type=" + messageType);
      continue;
    }
    recogniseSubagentToolUses(message);
    handleSystemTaskMessage(message);
    handleBackgroundTasksChanged(message);
    trackClaudeGoalFrame(message);
    if (supervisor.isCancellationInFlight) {
      if (message.type !== "result") {
        continue;
      }
      resetTurnState();
      finishClaimedTurn();
      supervisor.settleTurn();
      agentTurnOutput = "";
      continue;
    }
    if (message.type === "result" && supervisor.currentTurn === null) {
      log("daemon: result with no live turn \\u2014 ignored");
      continue;
    }
    if (isZeroWorkTaskNotificationResult(message)) {
      log(
        "daemon: zero-work task notification result ignored; active turn preserved"
      );
      continue;
    }
    if (supervisor.currentTurn === null) {
      if (!shouldMintSyntheticTurn(message)) {
        const messageType = typeof message.type === "string" ? message.type : "?";
        log(
          "daemon: between-turn " + messageType + " consumed without minting a synthetic turn"
        );
        continue;
      }
      await ensureSyntheticTurn();
      if (supervisor.currentTurn === null) {
        continue;
      }
      agentTurnOutput = "";
    }
    noteWatchedMessage();
    const processed = handleDaemonMessage(
      message,
      agentTurnOutput,
      agentTurnStartedAt,
      sawFirstMessageThisTurn,
      sawAssistantThisTurn
    );
    agentTurnOutput = processed.output;
    if (!processed.isResult) {
      continue;
    }
    endWatchedTurn();
    const resultAt = Date.now();
    log(
      "daemon[timing]: result message +" + (resultAt - agentTurnStartedAt) + "ms after turn start"
    );
    if (supervisor.currentTurn?.kind === "synthetic") {
      await finalizeSyntheticTurn(agentTurnOutput);
    } else {
      supervisor.beginFinalizing();
      await finalizeTurn(agentTurnOutput, agentRunner.readUsage);
      log(
        "daemon[timing]: finalizeTurn took " + (Date.now() - resultAt) + "ms"
      );
      supervisor.settleTurn();
    }
    if (supervisor.pendingClaim !== null && supervisor.currentTurn === null) {
      const parked = supervisor.takeClaim();
      if (parked === null) continue;
      await startRealAgentTurn(parked, agentRunner);
    }
  }
}
function handleDaemonMessage(message, output, turnStartedAt, sawFirstMessageThisTurn2, sawAssistantThisTurn2) {
  const messageType = typeof message.type === "string" ? message.type : "?";
  if (!sawFirstMessageThisTurn2.value) {
    sawFirstMessageThisTurn2.value = true;
    log(
      "daemon[timing]: first SDK message (" + messageType + ") +" + (Date.now() - turnStartedAt) + "ms after turn start"
    );
  }
  if (!sawAssistantThisTurn2.value && messageType === "assistant") {
    sawAssistantThisTurn2.value = true;
    log(
      "daemon[timing]: first assistant msg +" + (Date.now() - turnStartedAt) + "ms after turn start"
    );
  }
  const line = JSON.stringify(message) + "\\n";
  emitParsedStreamLine(line);
  const nextOutput = trimBufferHead(output + line);
  const isResult = message.type === "result";
  return { output: nextOutput, isResult };
}
function createWarmAgentRunner(sdk, options) {
  const { push, iterable } = createPromptStream();
  log("daemon: booting warm agent query()");
  const query = sdk.query({ prompt: iterable, options });
  const pending = [];
  let notify = null;
  let pumpFinished = false;
  const wakeWaiters = () => {
    const resume = notify;
    notify = null;
    if (resume) resume();
  };
  void (async () => {
    try {
      for await (const raw of query) {
        const message = sdkMessageJson(JSON.stringify(raw));
        if (message === null) continue;
        noteHarnessInitMessage(message, query);
        pending.push(message);
        wakeWaiters();
      }
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      log("daemon: agent query pump failed \\u2014 " + messageText);
    } finally {
      pumpFinished = true;
      wakeWaiters();
    }
  })();
  const waitMessage = async () => {
    while (pending.length === 0) {
      if (pumpFinished) return null;
      await new Promise((resolve) => {
        notify = resolve;
      });
      if (pending.length === 0 && pumpFinished) return null;
    }
    const message = pending.shift();
    return message ?? null;
  };
  const drainPending = () => {
    const drained = pending.slice();
    pending.length = 0;
    return drained;
  };
  const hasPending = () => pending.length > 0;
  const stopTask = async (taskId) => {
    if (typeof query.stopTask === "function") {
      await query.stopTask(taskId);
      return;
    }
    log("daemon: stopTask unavailable on SDK query handle");
  };
  const interrupt = async () => {
    if (typeof query.interrupt === "function") {
      await query.interrupt();
      return;
    }
    log("daemon: interrupt unavailable on SDK query handle");
  };
  const setPermissionMode = async (mode) => {
    if (typeof query.setPermissionMode !== "function") {
      log("daemon: setPermissionMode unavailable on SDK query handle");
      return;
    }
    try {
      await query.setPermissionMode(mode === "plan" ? "plan" : "default");
      log("daemon: permission mode set to " + mode);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log("daemon: setPermissionMode failed \\u2014 " + message);
    }
  };
  const readUsage = () => readSdkPlanUsage(query);
  return {
    push,
    waitMessage,
    drainPending,
    hasPending,
    stopTask,
    interrupt,
    readUsage,
    setPermissionMode
  };
}
async function runSdkDaemon() {
  if (!CLAIM_MUTATION) {
    log("daemon: CLAIM_MUTATION env is required in sdk-daemon mode");
    process.exit(1);
  }
  if (!OPEN_SYNTHETIC_TURN_MUTATION || !COMPLETE_SYNTHETIC_TURN_MUTATION) {
    log(
      "daemon: synthetic turn mutation env vars are required in sdk-daemon mode"
    );
    process.exit(1);
  }
  await bootWarmDaemon({
    paths: daemonPaths,
    logPrefix: "daemon",
    hasActiveWork: () => supervisor.hasWork,
    onDeposedIdle: () => {
      process.exit(0);
    }
  });
  startStreamingLoops();
  const sessionMode = prepareClaudeSessionState();
  const sdk = await loadSdk();
  const options = buildSdkOptions(sessionMode);
  const agentRunner = createWarmAgentRunner(sdk, options);
  currentAgentRunner = agentRunner;
  log(
    "runSdkDaemon started (entityId=" + (ENTITY_ID ?? "none") + ", mode=" + sessionMode.mode + ")"
  );
  log("daemon: warm query() live, claim watcher started");
  startTurnWatchdog();
  startClaimWatcher(agentRunner);
  try {
    await runDaemonMessagePump(agentRunner);
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    log("daemon: query failed \\u2014 " + messageText);
    persistTurnWork();
    try {
      const completionArgs = entityMutationArgs({
        success: false,
        result: null,
        error: "Agent SDK daemon failed: " + messageText,
        activityLog: serializeSteps(callbackState.accumulatedSteps)
      });
      appendCurrentTurnLease(completionArgs);
      await sendTurnCompletion(COMPLETION_MUTATION ?? "", completionArgs);
    } catch {
    }
  } finally {
    supervisor.stop();
    cleanOwnedMarkers(daemonPaths);
    await stopStreamingLoops();
  }
  process.exit(0);
}

// packages/backend/callback-src/providers/codexAppServerClient.ts
import { spawn as spawn2 } from "child_process";
import { createInterface } from "readline";

// node_modules/.pnpm/@openai+codex-sdk@0.146.0/node_modules/@openai/codex-sdk/dist/index.js
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { statSync as statSync4 } from "fs";
import path2 from "path";
import readline from "readline";
import { createRequire } from "module";
async function createOutputSchemaFile(schema) {
  if (schema === void 0) {
    return { cleanup: async () => {
    } };
  }
  if (!isJsonObject3(schema)) {
    throw new Error("outputSchema must be a plain JSON object");
  }
  const schemaDir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-output-schema-"));
  const schemaPath = path.join(schemaDir, "schema.json");
  const cleanup = async () => {
    try {
      await fs.rm(schemaDir, { recursive: true, force: true });
    } catch {
    }
  };
  try {
    await fs.writeFile(schemaPath, JSON.stringify(schema), "utf8");
    return { schemaPath, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
function isJsonObject3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var Thread = class {
  _exec;
  _options;
  _id;
  _threadOptions;
  /** Returns the ID of the thread. Populated after the first turn starts. */
  get id() {
    return this._id;
  }
  /* @internal */
  constructor(exec, options, threadOptions, id = null) {
    this._exec = exec;
    this._options = options;
    this._id = id;
    this._threadOptions = threadOptions;
  }
  /** Provides the input to the agent and streams events as they are produced during the turn. */
  async runStreamed(input, turnOptions = {}) {
    return { events: this.runStreamedInternal(input, turnOptions) };
  }
  async *runStreamedInternal(input, turnOptions = {}) {
    const { schemaPath, cleanup } = await createOutputSchemaFile(turnOptions.outputSchema);
    const options = this._threadOptions;
    const { prompt, images } = normalizeInput(input);
    const generator = this._exec.run({
      input: prompt,
      baseUrl: this._options.baseUrl,
      apiKey: this._options.apiKey,
      threadId: this._id,
      images,
      model: options?.model,
      sandboxMode: options?.sandboxMode,
      workingDirectory: options?.workingDirectory,
      skipGitRepoCheck: options?.skipGitRepoCheck,
      outputSchemaFile: schemaPath,
      modelReasoningEffort: options?.modelReasoningEffort,
      signal: turnOptions.signal,
      networkAccessEnabled: options?.networkAccessEnabled,
      webSearchMode: options?.webSearchMode,
      webSearchEnabled: options?.webSearchEnabled,
      approvalPolicy: options?.approvalPolicy,
      additionalDirectories: options?.additionalDirectories
    });
    try {
      for await (const item of generator) {
        let parsed;
        try {
          parsed = JSON.parse(item);
        } catch (error) {
          throw new Error(\`Failed to parse item: \${item}\`, { cause: error });
        }
        if (parsed.type === "thread.started") {
          this._id = parsed.thread_id;
        } else if (parsed.type === "turn.completed") {
          parsed.usage.cache_write_input_tokens ??= 0;
        }
        yield parsed;
      }
    } finally {
      await cleanup();
    }
  }
  /** Provides the input to the agent and returns the completed turn. */
  async run(input, turnOptions = {}) {
    const generator = this.runStreamedInternal(input, turnOptions);
    const items = [];
    let finalResponse = "";
    let usage = null;
    let turnFailure = null;
    for await (const event of generator) {
      if (event.type === "item.completed") {
        if (event.item.type === "agent_message") {
          finalResponse = event.item.text;
        }
        items.push(event.item);
      } else if (event.type === "turn.completed") {
        usage = event.usage;
      } else if (event.type === "turn.failed") {
        turnFailure = event.error;
        break;
      }
    }
    if (turnFailure) {
      throw new Error(turnFailure.message);
    }
    return { items, finalResponse, usage };
  }
};
function normalizeInput(input) {
  if (typeof input === "string") {
    return { prompt: input, images: [] };
  }
  const promptParts = [];
  const images = [];
  for (const item of input) {
    if (item.type === "text") {
      promptParts.push(item.text);
    } else if (item.type === "local_image") {
      images.push(item.path);
    }
  }
  return { prompt: promptParts.join("\\n\\n"), images };
}
var INTERNAL_ORIGINATOR_ENV = "CODEX_INTERNAL_ORIGINATOR_OVERRIDE";
var TYPESCRIPT_SDK_ORIGINATOR = "codex_sdk_ts";
var CODEX_NPM_NAME = "@openai/codex";
var PLATFORM_PACKAGE_BY_TARGET = {
  "x86_64-unknown-linux-musl": "@openai/codex-linux-x64",
  "aarch64-unknown-linux-musl": "@openai/codex-linux-arm64",
  "x86_64-apple-darwin": "@openai/codex-darwin-x64",
  "aarch64-apple-darwin": "@openai/codex-darwin-arm64",
  "x86_64-pc-windows-msvc": "@openai/codex-win32-x64",
  "aarch64-pc-windows-msvc": "@openai/codex-win32-arm64"
};
var moduleRequire = createRequire(import.meta.url);
var CodexExec = class {
  executablePath;
  pathDirs;
  envOverride;
  configOverrides;
  constructor(executablePath = null, env, configOverrides) {
    if (executablePath) {
      this.executablePath = executablePath;
      this.pathDirs = [];
    } else {
      const resolved = findCodexPath();
      this.executablePath = resolved.executablePath;
      this.pathDirs = resolved.pathDirs;
    }
    this.envOverride = env;
    this.configOverrides = configOverrides;
  }
  async *run(args) {
    const commandArgs = ["exec", "--experimental-json"];
    if (this.configOverrides) {
      for (const override of serializeConfigOverrides(this.configOverrides)) {
        commandArgs.push("--config", override);
      }
    }
    if (args.baseUrl) {
      commandArgs.push(
        "--config",
        \`openai_base_url=\${toTomlValue(args.baseUrl, "openai_base_url")}\`
      );
    }
    if (args.model) {
      commandArgs.push("--model", args.model);
    }
    if (args.sandboxMode) {
      commandArgs.push("--sandbox", args.sandboxMode);
    }
    if (args.workingDirectory) {
      commandArgs.push("--cd", args.workingDirectory);
    }
    if (args.additionalDirectories?.length) {
      for (const dir of args.additionalDirectories) {
        commandArgs.push("--add-dir", dir);
      }
    }
    if (args.skipGitRepoCheck) {
      commandArgs.push("--skip-git-repo-check");
    }
    if (args.outputSchemaFile) {
      commandArgs.push("--output-schema", args.outputSchemaFile);
    }
    if (args.modelReasoningEffort) {
      commandArgs.push("--config", \`model_reasoning_effort="\${args.modelReasoningEffort}"\`);
    }
    if (args.networkAccessEnabled !== void 0) {
      commandArgs.push(
        "--config",
        \`sandbox_workspace_write.network_access=\${args.networkAccessEnabled}\`
      );
    }
    if (args.webSearchMode) {
      commandArgs.push("--config", \`web_search="\${args.webSearchMode}"\`);
    } else if (args.webSearchEnabled === true) {
      commandArgs.push("--config", \`web_search="live"\`);
    } else if (args.webSearchEnabled === false) {
      commandArgs.push("--config", \`web_search="disabled"\`);
    }
    if (args.approvalPolicy) {
      commandArgs.push("--config", \`approval_policy="\${args.approvalPolicy}"\`);
    }
    if (args.threadId) {
      commandArgs.push("resume", args.threadId);
    }
    if (args.images?.length) {
      for (const image of args.images) {
        commandArgs.push("--image", image);
      }
    }
    const env = {};
    if (this.envOverride) {
      Object.assign(env, this.envOverride);
    } else {
      for (const [key, value] of Object.entries(process.env)) {
        if (value !== void 0) {
          env[key] = value;
        }
      }
    }
    if (!env[INTERNAL_ORIGINATOR_ENV]) {
      env[INTERNAL_ORIGINATOR_ENV] = TYPESCRIPT_SDK_ORIGINATOR;
    }
    if (args.apiKey) {
      env.CODEX_API_KEY = args.apiKey;
    }
    if (this.pathDirs.length > 0) {
      prependPathDirs(env, this.pathDirs);
    }
    const child = spawn(this.executablePath, commandArgs, {
      env,
      signal: args.signal
    });
    let spawnError = null;
    child.once("error", (err) => spawnError = err);
    if (!child.stdin) {
      child.kill();
      throw new Error("Child process has no stdin");
    }
    child.stdin.write(args.input);
    child.stdin.end();
    if (!child.stdout) {
      child.kill();
      throw new Error("Child process has no stdout");
    }
    const stderrChunks = [];
    if (child.stderr) {
      child.stderr.on("data", (data) => {
        stderrChunks.push(data);
      });
    }
    const exitPromise = new Promise(
      (resolve) => {
        child.once("exit", (code2, signal) => {
          resolve({ code: code2, signal });
        });
      }
    );
    const rl = readline.createInterface({
      input: child.stdout,
      crlfDelay: Infinity
    });
    try {
      for await (const line of rl) {
        yield line;
      }
      if (spawnError) throw spawnError;
      const { code: code2, signal } = await exitPromise;
      if (code2 !== 0 || signal) {
        const stderrBuffer = Buffer.concat(stderrChunks);
        const detail = signal ? \`signal \${signal}\` : \`code \${code2 ?? 1}\`;
        throw new Error(\`Codex Exec exited with \${detail}: \${stderrBuffer.toString("utf8")}\`);
      }
    } finally {
      rl.close();
      child.removeAllListeners();
      try {
        if (!child.killed) child.kill();
      } catch {
      }
    }
  }
};
function serializeConfigOverrides(configOverrides) {
  const overrides = [];
  flattenConfigOverrides(configOverrides, "", overrides);
  return overrides;
}
function flattenConfigOverrides(value, prefix, overrides) {
  if (!isPlainObject(value)) {
    if (prefix) {
      overrides.push(\`\${prefix}=\${toTomlValue(value, prefix)}\`);
      return;
    } else {
      throw new Error("Codex config overrides must be a plain object");
    }
  }
  const entries = Object.entries(value);
  if (!prefix && entries.length === 0) {
    return;
  }
  if (prefix && entries.length === 0) {
    overrides.push(\`\${prefix}={}\`);
    return;
  }
  for (const [key, child] of entries) {
    if (!key) {
      throw new Error("Codex config override keys must be non-empty strings");
    }
    if (child === void 0) {
      continue;
    }
    const path3 = prefix ? \`\${prefix}.\${key}\` : key;
    if (isPlainObject(child)) {
      flattenConfigOverrides(child, path3, overrides);
    } else {
      overrides.push(\`\${path3}=\${toTomlValue(child, path3)}\`);
    }
  }
}
function toTomlValue(value, path3) {
  if (typeof value === "string") {
    return JSON.stringify(value);
  } else if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(\`Codex config override at \${path3} must be a finite number\`);
    }
    return \`\${value}\`;
  } else if (typeof value === "boolean") {
    return value ? "true" : "false";
  } else if (Array.isArray(value)) {
    const rendered = value.map((item, index) => toTomlValue(item, \`\${path3}[\${index}]\`));
    return \`[\${rendered.join(", ")}]\`;
  } else if (isPlainObject(value)) {
    const parts = [];
    for (const [key, child] of Object.entries(value)) {
      if (!key) {
        throw new Error("Codex config override keys must be non-empty strings");
      }
      if (child === void 0) {
        continue;
      }
      parts.push(\`\${formatTomlKey(key)} = \${toTomlValue(child, \`\${path3}.\${key}\`)}\`);
    }
    return \`{\${parts.join(", ")}}\`;
  } else if (value === null) {
    throw new Error(\`Codex config override at \${path3} cannot be null\`);
  } else {
    const typeName = typeof value;
    throw new Error(\`Unsupported Codex config override value at \${path3}: \${typeName}\`);
  }
}
var TOML_BARE_KEY = /^[A-Za-z0-9_-]+\$/;
function formatTomlKey(key) {
  return TOML_BARE_KEY.test(key) ? key : JSON.stringify(key);
}
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function findCodexPath() {
  const { platform, arch } = process;
  let targetTriple = null;
  switch (platform) {
    case "linux":
    case "android":
      switch (arch) {
        case "x64":
          targetTriple = "x86_64-unknown-linux-musl";
          break;
        case "arm64":
          targetTriple = "aarch64-unknown-linux-musl";
          break;
        default:
          break;
      }
      break;
    case "darwin":
      switch (arch) {
        case "x64":
          targetTriple = "x86_64-apple-darwin";
          break;
        case "arm64":
          targetTriple = "aarch64-apple-darwin";
          break;
        default:
          break;
      }
      break;
    case "win32":
      switch (arch) {
        case "x64":
          targetTriple = "x86_64-pc-windows-msvc";
          break;
        case "arm64":
          targetTriple = "aarch64-pc-windows-msvc";
          break;
        default:
          break;
      }
      break;
    default:
      break;
  }
  if (!targetTriple) {
    throw new Error(\`Unsupported platform: \${platform} (\${arch})\`);
  }
  const platformPackage = PLATFORM_PACKAGE_BY_TARGET[targetTriple];
  if (!platformPackage) {
    throw new Error(\`Unsupported target triple: \${targetTriple}\`);
  }
  let vendorRoot;
  try {
    const codexPackageJsonPath = moduleRequire.resolve(\`\${CODEX_NPM_NAME}/package.json\`);
    const codexRequire = createRequire(codexPackageJsonPath);
    const platformPackageJsonPath = codexRequire.resolve(\`\${platformPackage}/package.json\`);
    vendorRoot = path2.join(path2.dirname(platformPackageJsonPath), "vendor");
  } catch {
    throw new Error(
      \`Unable to locate Codex CLI binaries. Ensure \${CODEX_NPM_NAME} is installed with optional dependencies.\`
    );
  }
  const codexBinaryName = process.platform === "win32" ? "codex.exe" : "codex";
  const nativePackage = resolveNativePackage(vendorRoot, targetTriple, codexBinaryName);
  if (!nativePackage) {
    throw new Error(
      \`Unable to locate Codex CLI binaries for \${targetTriple}. Ensure \${CODEX_NPM_NAME} is installed with optional dependencies.\`
    );
  }
  return nativePackage;
}
function resolveNativePackage(vendorRoot, targetTriple, codexBinaryName) {
  const packageRoot = path2.join(vendorRoot, targetTriple);
  const packageBinaryPath = path2.join(packageRoot, "bin", codexBinaryName);
  if (isFile(packageBinaryPath) && isFile(path2.join(packageRoot, "codex-package.json"))) {
    return {
      executablePath: packageBinaryPath,
      pathDirs: existingDirs(path2.join(packageRoot, "codex-path"))
    };
  }
  const legacyBinaryPath = path2.join(packageRoot, "codex", codexBinaryName);
  if (isFile(legacyBinaryPath)) {
    return {
      executablePath: legacyBinaryPath,
      pathDirs: existingDirs(path2.join(packageRoot, "path"))
    };
  }
  return null;
}
function existingDirs(...dirs) {
  return dirs.filter(isDirectory);
}
function prependPathDirs(env, pathDirs, platform = process.platform) {
  const pathKey = pathEnvKey(env, platform);
  if (platform === "win32") {
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === "path" && key !== pathKey) {
        delete env[key];
      }
    }
  }
  const existingEntries = (env[pathKey] ?? "").split(path2.delimiter).filter((entry) => entry.length > 0 && !pathDirs.includes(entry));
  env[pathKey] = [...pathDirs, ...existingEntries].join(path2.delimiter);
}
function pathEnvKey(env, platform) {
  if (platform !== "win32") {
    return "PATH";
  }
  const matchingKeys = Object.keys(env).filter((key) => key.toLowerCase() === "path");
  return matchingKeys.includes("Path") ? "Path" : matchingKeys.at(-1) ?? "PATH";
}
function isFile(filePath) {
  try {
    return statSync4(filePath).isFile();
  } catch {
    return false;
  }
}
function isDirectory(filePath) {
  try {
    return statSync4(filePath).isDirectory();
  } catch {
    return false;
  }
}
var Codex = class {
  exec;
  options;
  constructor(options = {}) {
    const { codexPathOverride, env, config } = options;
    this.exec = new CodexExec(codexPathOverride, env, config);
    this.options = options;
  }
  /**
   * Starts a new conversation with an agent.
   * @returns A new thread instance.
   */
  startThread(options = {}) {
    return new Thread(this.exec, this.options, options);
  }
  /**
   * Resumes a conversation with an agent based on the thread id.
   * Threads are persisted in ~/.codex/sessions.
   *
   * @param id The id of the thread to resume.
   * @returns A new thread instance.
   */
  resumeThread(id, options = {}) {
    return new Thread(this.exec, this.options, options, id);
  }
};

// packages/backend/callback-src/providers/codexSdk.ts
var CODEX_CLI_PACKAGE = "@openai/codex";
function codexExecutablePath() {
  return resolvePinnedCliBinary({
    packageName: CODEX_CLI_PACKAGE,
    binName: "codex",
    pinnedVersion: process.env.CODEX_CLI_PINNED_VERSION || null,
    fallbackBinPath: CODEX_BIN_PATH
  });
}
function codexEnvironment() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== void 0) env[key] = value;
  }
  env.CODEX_HOME = CODEX_RUNTIME_HOME_DIR;
  return env;
}
function buildCodexSdkThreadOptions() {
  return {
    model: normalizedCodexModel,
    sandboxMode: "danger-full-access",
    workingDirectory: WORK_DIR,
    skipGitRepoCheck: true,
    approvalPolicy: "never"
  };
}
function agentMessageDelta(event, priorTextByItem) {
  if (event.type !== "item.updated" && event.type !== "item.completed" || event.item.type !== "agent_message") {
    return "";
  }
  const previous = priorTextByItem.get(event.item.id) ?? "";
  const current = event.item.text;
  priorTextByItem.set(event.item.id, current);
  if (!current || current === previous) return "";
  return current.startsWith(previous) ? current.slice(previous.length) : current;
}
async function runCodexSdkAttempt(sessionMode) {
  beginSdkAttempt("runCodexSdkAttempt", sessionMode, () => ({
    label: "Starting Codex SDK...",
    detail: sessionMode.mode === "resume" ? "Restoring saved context..." : "Creating Codex thread..."
  }));
  let attemptOutput = "";
  let lastEventAt2 = Date.now();
  let timedOutForNoOutput = false;
  let timedOutForMaxRuntime = false;
  let sawCompletedTurn = false;
  let turnFailed = false;
  let attemptErrorMessage = "";
  const abortController = new AbortController();
  const agentTextByItem = /* @__PURE__ */ new Map();
  const codex = new Codex({
    codexPathOverride: codexExecutablePath(),
    env: codexEnvironment()
  });
  const threadOptions = buildCodexSdkThreadOptions();
  const thread = sessionMode.mode === "resume" && sessionMode.sessionId ? codex.resumeThread(sessionMode.sessionId, threadOptions) : codex.startThread(threadOptions);
  const healthTimer = setInterval(() => {
    const now = Date.now();
    if (callbackState.fatalHeartbeatErrorMessage) {
      attemptErrorMessage = callbackState.fatalHeartbeatErrorMessage;
      abortController.abort();
      return;
    }
    if (now - callbackState.activeAttemptStartedAt > MAX_TOTAL_RUNTIME_MS) {
      timedOutForMaxRuntime = true;
      log("runCodexSdkAttempt: max runtime exceeded \\u2014 aborting turn");
      abortController.abort();
      return;
    }
    if (callbackState.inFlightToolUses > 0) {
      lastEventAt2 = now;
    }
    if (!sawCompletedTurn && now - lastEventAt2 > NO_OUTPUT_TIMEOUT_MS * 5) {
      timedOutForNoOutput = true;
      log("runCodexSdkAttempt: no SDK events \\u2014 aborting turn");
      abortController.abort();
    }
  }, NO_OUTPUT_CHECK_INTERVAL_MS);
  const emitLine = (line) => {
    emitParsedStreamLine(line);
    attemptOutput = trimBufferHead(attemptOutput + line);
  };
  try {
    const streamed = await thread.runStreamed(withSystemPrompt(readTurnPrompt()), {
      signal: abortController.signal
    });
    for await (const event of streamed.events) {
      lastEventAt2 = Date.now();
      const delta = agentMessageDelta(event, agentTextByItem);
      if (delta) {
        emitLine(
          JSON.stringify({ type: "item.agent_message.delta", delta }) + "\\n"
        );
        if (callbackState.firstTextBlockAt === 0) callbackState.firstTextBlockAt = Date.now();
      }
      emitLine(JSON.stringify(event) + "\\n");
      if (event.type === "turn.completed") sawCompletedTurn = true;
      if (event.type === "turn.failed") {
        turnFailed = true;
        attemptErrorMessage = event.error.message;
      }
      if (event.type === "error") {
        turnFailed = true;
        attemptErrorMessage = event.message;
      }
      if (timedOutForMaxRuntime || timedOutForNoOutput) break;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!abortController.signal.aborted || !attemptErrorMessage) {
      attemptErrorMessage = message;
    }
    log("runCodexSdkAttempt: turn failed \\u2014 " + message);
  } finally {
    clearInterval(healthTimer);
  }
  if (attemptErrorMessage) {
    recordSdkAttemptFailure(attemptErrorMessage);
  }
  return finishSdkAttempt({
    name: "runCodexSdkAttempt",
    sawResult: sawCompletedTurn,
    resultIsError: turnFailed || Boolean(attemptErrorMessage),
    timedOutForNoOutput,
    timedOutForMaxRuntime,
    output: attemptOutput,
    errorLabel: "error",
    errorMessage: attemptErrorMessage
  });
}

// packages/backend/callback-src/providers/codexAppServerClient.ts
function responseErrorMessage(message) {
  const error = asJsonObject(message.error);
  return typeof error.message === "string" ? error.message : "Codex App Server request failed";
}
var CodexAppServerClient = class {
  child = null;
  nextId = 1;
  pending = /* @__PURE__ */ new Map();
  notifications = [];
  terminalError = null;
  start() {
    const command = codexExecutablePath();
    this.child = spawn2(command, ["app-server"], {
      cwd: WORK_DIR,
      env: { ...process.env, CODEX_HOME: CODEX_RUNTIME_HOME_DIR },
      stdio: ["pipe", "pipe", "pipe"]
    });
    const stdout = createInterface({ input: this.child.stdout });
    stdout.on("line", (line) => this.handleLine(line));
    this.child.stderr.on("data", (chunk) => {
      const text = chunk.toString("utf8").trim();
      if (text) log("codex app-server stderr: " + text);
    });
    this.child.on("error", (error) => this.fail(error));
    this.child.on("exit", (code2, signal) => {
      this.fail(
        new Error(
          "Codex App Server exited (code=" + String(code2) + ", signal=" + String(signal ?? "none") + ")"
        )
      );
    });
  }
  async initialize() {
    await this.request("initialize", {
      clientInfo: { name: "eva", title: "Eva", version: "1.0.0" }
    });
    this.notify("initialized", {});
  }
  request(method, params) {
    if (this.terminalError) return Promise.reject(this.terminalError);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Codex App Server request timed out: " + method));
      }, 9e4);
      this.pending.set(id, { resolve, reject, timeout });
      this.write({ id, method, params });
    });
  }
  notify(method, params) {
    this.write({ method, params });
  }
  drainNotifications() {
    const drained = this.notifications;
    this.notifications = [];
    return drained;
  }
  hasNotifications() {
    return this.notifications.length > 0;
  }
  getError() {
    return this.terminalError;
  }
  stop() {
    this.child?.kill("SIGTERM");
  }
  write(message) {
    if (!this.child || !this.child.stdin.writable) {
      throw this.terminalError ?? new Error("Codex App Server is not running");
    }
    this.child.stdin.write(JSON.stringify(message) + "\\n");
  }
  handleLine(line) {
    const message = tryParseJsonObject(line);
    if (!message) return;
    if (typeof message.id === "number" && typeof message.method !== "string") {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timeout);
      if (message.error !== void 0) {
        pending.reject(new Error(responseErrorMessage(message)));
      } else {
        pending.resolve(message.result ?? null);
      }
      return;
    }
    if (typeof message.method !== "string") return;
    if (typeof message.id === "number") {
      this.write({
        id: message.id,
        error: {
          code: -32601,
          message: "Eva does not handle App Server requests: " + message.method
        }
      });
      return;
    }
    this.notifications.push({
      method: message.method,
      params: asJsonObject(message.params)
    });
  }
  fail(error) {
    if (this.terminalError) return;
    this.terminalError = error;
    for (const request of this.pending.values()) {
      clearTimeout(request.timeout);
      request.reject(error);
    }
    this.pending.clear();
  }
};

// packages/backend/callback-src/providers/codexAppServerDaemon.ts
var IDLE_EXIT_MS2 = DAEMON_CLAIM_POLL_TIMING.idleExitMs;
var POLL_INTERVAL_MS3 = DAEMON_CLAIM_POLL_TIMING.fastPollIntervalMs;
var paths = resolveDaemonPaths();
var supervisor2 = new DaemonSupervisor();
var activeTurnStartedAt = 0;
var lastEventAt = 0;
var lastIdleActivityAt = Date.now();
var lastClaimAt = 0;
var finalText = "";
var exitWithError = false;
var threadTotalUsage = null;
var turnStartUsage = null;
function stringField2(value, field) {
  const object = asJsonObject(value);
  return typeof object[field] === "string" ? object[field] : "";
}
function nestedId(value, field) {
  return stringField2(asJsonObject(value)[field], "id");
}
function resetTurnState2() {
  resetDaemonTurnStreamingState();
  callbackState.inFlightToolIds.clear();
  activeTurnStartedAt = 0;
  finalText = "";
}
function emitEvent(event) {
  emitParsedStreamLine(JSON.stringify(event) + "\\n");
}
function normalizeAppServerNotification(notification) {
  const { method, params } = notification;
  if (method === "turn/started") return { type: "turn.started" };
  if (method === "turn/completed") return { type: "turn.completed" };
  if (method === "item/started") {
    return { type: "item.started", item: asJsonObject(params.item) };
  }
  if (method === "item/completed") {
    return { type: "item.completed", item: asJsonObject(params.item) };
  }
  if (method === "item/agentMessage/delta" && typeof params.delta === "string") {
    return { type: "item.agent_message.delta", delta: params.delta };
  }
  if (method === "item/reasoning/textDelta" && typeof params.delta === "string") {
    return { type: "item.reasoning.delta", delta: params.delta };
  }
  if (method === "item/reasoning/summaryTextDelta" && typeof params.delta === "string") {
    return { type: "item.reasoning.delta", delta: params.delta };
  }
  return null;
}
function readTokenCount(source, key) {
  const value = source ? source[key] : 0;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function computeTurnUsageDelta(start, end) {
  if (!end) return null;
  const delta = (key) => Math.max(0, readTokenCount(end, key) - readTokenCount(start, key));
  return {
    inputTokens: delta("inputTokens"),
    cachedInputTokens: delta("cachedInputTokens"),
    cacheWriteInputTokens: delta("cacheWriteInputTokens"),
    outputTokens: delta("outputTokens")
  };
}
function turnError(params) {
  const turn = asJsonObject(params.turn);
  const error = asJsonObject(turn.error);
  return typeof error.message === "string" ? error.message : null;
}
async function finalizeTurn2(success, error) {
  await drainStreamingAndCompleteSteps();
  const result = finalText || callbackState.currentStreamedContent || callbackState.rawOutput;
  if (await reconcileStreamingAndPersist()) return;
  const usage = computeTurnUsageDelta(turnStartUsage, threadTotalUsage);
  const completionArgs = buildTurnCompletionPayload({
    success,
    result,
    error,
    activityLog: serializeFinalSteps(callbackState.accumulatedSteps, result),
    rawResultEvent: usage ? buildCodexResultEvent(usage) : void 0
  });
  appendClaimedTurnCompletion(completionArgs);
  await deliverCompletionWithMedia(completionArgs);
  finishClaimedTurn();
  syncCodexStateToPersist();
  log("codex daemon: turn finalized success=" + success);
}
async function failActiveTurn(error) {
  if (supervisor2.currentTurn === null && activeTurnStartedAt === 0) return;
  supervisor2.beginFinalizing();
  try {
    await finalizeTurn2(false, error);
  } catch {
  }
  exitWithError = true;
  supervisor2.stop();
}
function processNotification(notification) {
  lastEventAt = Date.now();
  if (notification.method === "thread/tokenUsage/updated") {
    const total = asJsonObject(
      asJsonObject(notification.params.tokenUsage).total
    );
    if (Object.keys(total).length > 0) threadTotalUsage = total;
  }
  const event = normalizeAppServerNotification(notification);
  if (event) emitEvent(event);
  if (notification.method === "item/completed") {
    const item = asJsonObject(notification.params.item);
    const text = getCodexAgentMessageText(item);
    if (text) finalText = text;
  }
  if (notification.method !== "turn/completed") return null;
  const turn = asJsonObject(notification.params.turn);
  const status = typeof turn.status === "string" ? turn.status : "failed";
  lastIdleActivityAt = Date.now();
  if (supervisor2.isCancellationInFlight || status === "interrupted") {
    finishClaimedTurn();
    resetTurnState2();
    supervisor2.settleTurn();
    return null;
  }
  supervisor2.beginFinalizing();
  return finalizeTurn2(
    status === "completed",
    turnError(notification.params)
  ).then(() => {
    resetTurnState2();
    supervisor2.settleTurn();
  });
}
async function establishThread(client, sessionMode) {
  if (sessionMode.sessionId) {
    try {
      const resumed = await client.request("thread/resume", {
        threadId: sessionMode.sessionId
      });
      const resumedId = nestedId(resumed, "thread") || sessionMode.sessionId;
      log("codex daemon: resumed thread " + resumedId);
      return resumedId;
    } catch (error) {
      log(
        "codex daemon: resume failed, starting fresh: " + (error instanceof Error ? error.message : String(error))
      );
    }
  }
  const started2 = await client.request("thread/start", {
    model: normalizedCodexModel,
    cwd: WORK_DIR,
    approvalPolicy: "never",
    serviceName: "eva"
  });
  const threadId = nestedId(started2, "thread");
  if (!threadId) throw new Error("Codex App Server did not return a thread id");
  return threadId;
}
async function startTurn(client, turn) {
  resetTurnState2();
  if (!supervisor2.beginStarting({ providerTurnId: "" })) {
    throw new Error("Codex daemon could not enter starting state");
  }
  startClaimedTurn(turn);
  await materializeTurnAttachments(turn);
  const text = withSystemPrompt(turn.prompt);
  activeTurnStartedAt = Date.now();
  lastEventAt = activeTurnStartedAt;
  turnStartUsage = threadTotalUsage;
  const result = await client.request("turn/start", {
    threadId: callbackState.activeCodexThreadId,
    input: [{ type: "text", text }],
    cwd: WORK_DIR,
    model: normalizedCodexModel,
    approvalPolicy: "never",
    sandboxPolicy: { type: "externalSandbox", networkAccess: "enabled" },
    ...codexReasoningEffort ? { effort: codexReasoningEffort } : {}
  });
  const providerTurnId = nestedId(result, "turn");
  if (!providerTurnId)
    throw new Error("Codex App Server did not return a turn id");
  if (!supervisor2.markRunning({ providerTurnId })) {
    throw new Error("Codex daemon could not enter running state");
  }
  lastIdleActivityAt = activeTurnStartedAt;
  callbackState.activeAttemptStartedAt = activeTurnStartedAt;
  log("codex daemon: turn started " + providerTurnId);
}
function liveProviderTurnId() {
  if (supervisor2.phase !== "running") return "";
  return supervisor2.currentTurn?.providerTurnId ?? "";
}
async function runCodexAppServerDaemon() {
  if (!CLAIM_MUTATION)
    throw new Error("CLAIM_MUTATION is required for Codex App Server mode");
  await bootWarmDaemon({
    paths,
    logPrefix: "codex daemon",
    hasActiveWork: () => supervisor2.hasWork,
    onDeposedIdle: () => {
      exitWithError = true;
      supervisor2.stop();
    }
  });
  startStreamingLoops();
  const client = new CodexAppServerClient();
  const claimGate = openClaimGate();
  try {
    const sessionMode = prepareCodexSessionState();
    client.start();
    await client.initialize();
    callbackState.activeCodexThreadId = await establishThread(client, sessionMode);
    writeCodexSessionState();
    syncCodexStateToPersist();
    emitEvent({ type: "thread.started", thread_id: callbackState.activeCodexThreadId });
    log("codex daemon: app-server ready thread=" + callbackState.activeCodexThreadId);
    while (!supervisor2.isStopping) {
      if (callbackScriptWentStale()) supervisor2.noticeRefresh();
      const refreshDecision = supervisor2.decideRefresh({
        watchedTurnActive: supervisor2.currentTurn !== null,
        backgroundAgentCount: 0,
        sdkMessagePending: client.hasNotifications()
      });
      if (refreshDecision.action === "exit") break;
      const terminalError = client.getError();
      if (terminalError) throw terminalError;
      for (const notification of client.drainNotifications()) {
        const completion = processNotification(notification);
        if (completion) await completion;
      }
      const claimNow = Date.now();
      const steerArgs = steerClaimArgs(liveProviderTurnId() !== "");
      if (claimNow - lastClaimAt >= selectClaimPollIntervalMs({
        busy: supervisor2.hasWork,
        lastIdleActivityAtMs: lastIdleActivityAt,
        now: claimNow
      }) && claimGate.shouldClaim(steerArgs.steerAcks !== void 0)) {
        lastClaimAt = claimNow;
        await supervisor2.whileClaiming(async () => {
          const acceptTurn = supervisor2.phase === "idle" && supervisor2.pendingClaim === null;
          const claimed = await requestTurnClaim({
            model: MODEL,
            acceptTurn,
            ...steerArgs
          });
          confirmSteerAcks(steerArgs);
          const providerTurnId = supervisor2.currentTurn?.providerTurnId ?? "";
          if (readCancelRequested(claimed) && providerTurnId && supervisor2.beginCancellation()) {
            void client.request("turn/interrupt", {
              threadId: callbackState.activeCodexThreadId,
              turnId: providerTurnId
            }).catch((error) => {
              const message = error instanceof Error ? error.message : String(error);
              log("codex daemon: interrupt failed \\u2014 " + message);
            });
          }
          await deliverSteers(readSteers(claimed), async (text) => {
            const turnId = liveProviderTurnId();
            if (!turnId) return false;
            await client.request("turn/steer", {
              threadId: callbackState.activeCodexThreadId,
              expectedTurnId: turnId,
              input: [{ type: "text", text }]
            });
            lastEventAt = Date.now();
            return true;
          });
          const claimedTurn = readClaimedTurn(claimed);
          if (claimedTurn) {
            routeClaimedTurn({
              turn: claimedTurn,
              hasActiveRealTurn: supervisor2.currentTurn !== null,
              isCancellationInFlight: supervisor2.isCancellationInFlight,
              park: () => supervisor2.parkClaim(claimedTurn),
              logPrefix: "codex daemon"
            });
          }
        });
      }
      if (supervisor2.currentTurn === null && supervisor2.pendingClaim !== null) {
        const next = supervisor2.takeClaim();
        if (next === null) continue;
        await startTurn(client, next);
      }
      const now = Date.now();
      if (callbackState.inFlightToolUses > 0) {
        lastEventAt = now;
      }
      if (supervisor2.currentTurn !== null && now - activeTurnStartedAt > MAX_TOTAL_RUNTIME_MS) {
        await failActiveTurn(
          TURN_MAX_RUNTIME_ERROR
        );
      } else if (supervisor2.currentTurn !== null && now - lastEventAt > NO_MESSAGE_TIMEOUT_MS) {
        await failActiveTurn(
          "The assistant stopped responding. Please try again."
        );
      } else if (!supervisor2.hasWork && now - lastIdleActivityAt > IDLE_EXIT_MS2) {
        break;
      }
      await claimGate.sleep(POLL_INTERVAL_MS3);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log("codex daemon failed: " + message);
    await failActiveTurn("Codex App Server failed: " + message);
  } finally {
    client.stop();
    cleanOwnedMarkers(paths);
    await stopStreamingLoops();
  }
  process.exit(exitWithError ? 1 : 0);
}

// packages/backend/callback-src/providers/cursorSdkDaemon.ts
import { spawn as spawn3 } from "child_process";
import { readFileSync as readFileSync10, unlinkSync as unlinkSync2, writeFileSync as writeFileSync12 } from "fs";

// packages/backend/callback-src/providers/cursorSdk.ts
import {
  mkdirSync as mkdirSync7,
  readFileSync as readFileSync9,
  renameSync as renameSync2,
  statSync as statSync5,
  writeFileSync as writeFileSync11
} from "fs";
import * as nodeModule from "node:module";
var SDK_PACKAGE2 = "@cursor/sdk";
var SDK_VERSION2 = "1.0.28";
var SDK_ENTRY_RELPATH = "/dist/esm/index.js";
var SDK_SQLITE_ENTRY_RELPATH = "/dist/esm/sqlite.js";
var CURSOR_AGENT_SETUP_TIMEOUT_MS = 3e4;
var CURSOR_SDK_LOCAL_MODEL_CATALOG_ENV = "CURSOR_SDK_LOCAL_MODEL_CATALOG_JSON";
var CURSOR_SEND_START_TIMEOUT_MS = 6e4;
var CURSOR_FIRST_VISIBLE_EVENT_TIMEOUT_MS = NO_OUTPUT_TIMEOUT_MS * 5;
var CURSOR_POST_EVENT_SILENCE_TIMEOUT_MS = NO_OUTPUT_TIMEOUT_MS * 5;
var CURSOR_RESULT_SETTLE_TIMEOUT_MS = 3e4;
var CursorPhaseTimeoutError = class extends Error {
  constructor(phase, timeoutMs) {
    super(
      "Cursor stalled while " + phase + " for " + Math.round(timeoutMs / 1e3) + " seconds."
    );
    this.phase = phase;
    this.timeoutMs = timeoutMs;
    this.name = "CursorPhaseTimeoutError";
  }
};
async function waitForCursorPhase(args) {
  let timer = null;
  const deadline = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      try {
        args.onTimeout?.();
      } catch {
      }
      reject(new CursorPhaseTimeoutError(args.phase, args.timeoutMs));
    }, args.timeoutMs);
  });
  try {
    return await Promise.race([args.task, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function shouldRetryStalledCursorResume(error) {
  return error instanceof CursorPhaseTimeoutError && (error.phase === "starting the model run" || error.phase === "waiting for the first model event");
}
function shouldRetryStalledCursorCreate(error) {
  return error instanceof CursorPhaseTimeoutError && error.phase === "creating a fresh agent";
}
function canReplaceCursorAgent(error) {
  return isAgentNotFound(error);
}
function cursorEventHasVisibleActivity(type) {
  return type === "thinking" || type === "assistant" || type === "tool_call";
}
function cursorEventWaitTimeoutMs(args) {
  if (args.toolInFlight || args.compactionInFlight) return MAX_TOTAL_RUNTIME_MS;
  if (args.sawVisibleActivity) return CURSOR_POST_EVENT_SILENCE_TIMEOUT_MS;
  return Math.max(
    1,
    args.lastEventAt + CURSOR_FIRST_VISIBLE_EVENT_TIMEOUT_MS - args.now
  );
}
function cursorModeParams(model, fastMode, use1mContext) {
  const params = [];
  if (model === "grok-4.7" || model === "grok-4.6" || model === "grok-4.5" || model === "composer-2.5") {
    params.push({ id: "fast", value: fastMode ? "true" : "false" });
  }
  if (use1mContext) {
    params.push({ id: "context", value: "1m" });
  }
  return params;
}
function filterModeParamsByModel(candidates, model, opted) {
  if (!model) {
    return candidates.filter(
      (param) => param.id === "fast" ? opted.fastMode : opted.use1mContext
    );
  }
  const definitions = Array.isArray(model.parameters) ? model.parameters : [];
  return candidates.filter(
    (param) => definitions.some((definition) => {
      if (!definition || definition.id !== param.id) return false;
      const values = Array.isArray(definition.values) ? definition.values : [];
      return values.length === 0 || values.some((entry) => entry && entry.value === param.value);
    })
  );
}
function enableSdkCompileCache() {
  try {
    nodeModule.enableCompileCache?.();
  } catch {
  }
}
function flushSdkCompileCache() {
  try {
    nodeModule.flushCompileCache?.();
  } catch {
  }
}
var loadedSdk = null;
var loadedSdkSqlite = null;
function loadCursorSdk() {
  enableSdkCompileCache();
  loadedSdk ??= import(resolvePinnedSdkEntry({
    packageName: SDK_PACKAGE2,
    version: SDK_VERSION2,
    entryRelPath: SDK_ENTRY_RELPATH
  })).then(
    (mod) => {
      flushSdkCompileCache();
      return mod;
    },
    (error) => {
      loadedSdk = null;
      throw error;
    }
  );
  return loadedSdk;
}
function loadCursorSdkSqlite() {
  enableSdkCompileCache();
  loadedSdkSqlite ??= import(resolvePinnedSdkEntry({
    packageName: SDK_PACKAGE2,
    version: SDK_VERSION2,
    entryRelPath: SDK_SQLITE_ENTRY_RELPATH
  })).then(
    (mod) => {
      flushSdkCompileCache();
      return mod;
    },
    (error) => {
      loadedSdkSqlite = null;
      throw error;
    }
  );
  return loadedSdkSqlite;
}
function preloadCursorSdk() {
  try {
    loadCursorSdk().catch(() => void 0);
    loadCursorSdkSqlite().catch(() => void 0);
  } catch {
  }
}
function cursorModelCatalogJson(models) {
  if (models.length === 0) return null;
  const valid = models.every(
    (entry) => entry !== null && typeof entry === "object" && typeof entry.id === "string"
  );
  if (!valid) return null;
  return JSON.stringify(
    models.map(
      (entry) => Array.isArray(entry.aliases) ? { id: entry.id, aliases: entry.aliases } : { id: entry.id }
    )
  );
}
var CURSOR_MODEL_RESOLUTION_CACHE_FILE = CURSOR_RUNTIME_HOME_DIR + "/model-resolution.json";
var CURSOR_MODEL_RESOLUTION_MAX_AGE_MS = 60 * 60 * 1e3;
function cursorModelResolutionKey() {
  return [
    normalizedCursorModel,
    cursorReasoningLevel,
    String(cursorFastMode),
    String(cursorUse1mContext)
  ].join("|");
}
function readCachedCursorModelResolution() {
  try {
    const ageMs = Date.now() - statSync5(CURSOR_MODEL_RESOLUTION_CACHE_FILE).mtimeMs;
    if (ageMs > CURSOR_MODEL_RESOLUTION_MAX_AGE_MS) return null;
    const cached = JSON.parse(
      readFileSync9(CURSOR_MODEL_RESOLUTION_CACHE_FILE, "utf8")
    );
    if (!isJsonObject(cached)) {
      return null;
    }
    const selection = cached.selection;
    if (cached.key !== cursorModelResolutionKey() || typeof cached.catalog !== "string" || !selection || typeof selection !== "object" || Array.isArray(selection) || typeof selection.id !== "string") {
      return null;
    }
    const params = [];
    for (const param of Array.isArray(selection.params) ? selection.params : []) {
      if (!isJsonObject(param)) continue;
      if (typeof param.id !== "string" || typeof param.value !== "string") {
        continue;
      }
      params.push({ id: param.id, value: param.value });
    }
    return {
      selection: params.length > 0 ? { id: selection.id, params } : { id: selection.id },
      catalog: cached.catalog
    };
  } catch {
    return null;
  }
}
function writeCachedCursorModelResolution(resolution) {
  try {
    mkdirSync7(CURSOR_RUNTIME_HOME_DIR, { recursive: true });
    const tmpFile = CURSOR_MODEL_RESOLUTION_CACHE_FILE + "." + String(process.pid);
    writeFileSync11(
      tmpFile,
      JSON.stringify({ key: cursorModelResolutionKey(), ...resolution })
    );
    renameSync2(tmpFile, CURSOR_MODEL_RESOLUTION_CACHE_FILE);
  } catch (error) {
    log(
      "resolveCursorModelSelection: cache write failed (" + (error instanceof Error ? error.message : String(error)) + ")"
    );
  }
}
async function resolveCursorModelSelection(sdk) {
  const cached = readCachedCursorModelResolution();
  const resolution = cached ?? await fetchCursorModelSelection(sdk);
  if (cached) {
    void fetchCursorModelSelection(sdk).catch(() => void 0);
  }
  if (resolution.catalog) {
    process.env[CURSOR_SDK_LOCAL_MODEL_CATALOG_ENV] = resolution.catalog;
  }
  return resolution.selection;
}
async function fetchCursorModelSelection(sdk) {
  const base = normalizedCursorModel;
  let models = null;
  try {
    const list = sdk.Cursor?.models?.list;
    if (list) {
      const listed = await waitForCursorPhase({
        task: list(),
        phase: "fetching the model list",
        timeoutMs: CURSOR_AGENT_SETUP_TIMEOUT_MS
      });
      if (Array.isArray(listed)) models = listed;
    }
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    log(
      "resolveCursorModelSelection: model list failed \\u2014 keeping opted-in params only (" + messageText + ")"
    );
  }
  const model = models?.find(
    (entry) => entry && typeof entry === "object" && entry.id === base
  );
  if (models && !model) {
    log(
      "resolveCursorModelSelection: model " + base + " not in Cursor.models.list \\u2014 keeping opted-in params only"
    );
  }
  const catalog = models ? cursorModelCatalogJson(models) : null;
  const selection = selectCursorModel(model);
  if (catalog && model) {
    writeCachedCursorModelResolution({ selection, catalog });
  }
  return { selection, catalog };
}
function selectCursorModel(model) {
  const base = normalizedCursorModel;
  const level = cursorReasoningLevel;
  const candidates = cursorModeParams(base, cursorFastMode, cursorUse1mContext);
  const opted = { fastMode: cursorFastMode, use1mContext: cursorUse1mContext };
  const params = filterModeParamsByModel(candidates, model, opted);
  if (params.length < candidates.length && model) {
    log(
      "resolveCursorModelSelection: " + base + " does not declare " + candidates.filter((candidate) => !params.some((p) => p.id === candidate.id)).map((candidate) => candidate.id).join(", ") + " \\u2014 dropped"
    );
  }
  if (!level || !model) {
    return params.length > 0 ? { id: base, params } : { id: base };
  }
  for (const definition of model.parameters ?? []) {
    if (!definition || typeof definition.id !== "string") continue;
    const values = Array.isArray(definition.values) ? definition.values : [];
    if (values.some((entry) => entry && entry.value === level)) {
      log(
        "resolveCursorModelSelection: " + base + " reasoning level " + level + " via parameter " + definition.id
      );
      params.push({ id: definition.id, value: level });
      return { id: base, params };
    }
  }
  for (const variant of model.variants ?? []) {
    const variantParams = Array.isArray(variant?.params) ? variant.params : [];
    if (variantParams.some((param) => param && param.value === level)) {
      log(
        "resolveCursorModelSelection: " + base + " reasoning level " + level + " via variant params"
      );
      const remainingVariantParams = variantParams.filter(
        (variantParam) => !params.some((param) => param.id === variantParam.id)
      );
      return { id: base, params: [...params, ...remainingVariantParams] };
    }
  }
  log(
    "resolveCursorModelSelection: " + base + " exposes no parameter accepting '" + level + "' \\u2014 sending base id"
  );
  return params.length > 0 ? { id: base, params } : { id: base };
}
function errorCode(error) {
  const withCode = error;
  return typeof withCode.code === "string" ? withCode.code : "";
}
function isAgentNotFound(error) {
  return errorCode(error) === "agent_not_found" || error.message.includes("agent_not_found");
}
var RESOURCE_EXHAUSTED_RETRY_DELAYS_MS = [15e3, 3e4];
function isResourceExhaustedMessage(text) {
  return text.includes("resource_exhausted");
}
var RESOURCE_EXHAUSTED_CHAT_MESSAGE = "Cursor rejected the request: rate limit or usage quota exhausted (resource_exhausted). No tokens were used. Wait a minute and try again, or switch to a different model.";
var EMPTY_CURSOR_COST_SNAPSHOT = {
  totalRawCents: null,
  entries: []
};
function readCursorCostSnapshot(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return EMPTY_CURSOR_COST_SNAPSHOT;
  }
  const runs = Array.isArray(value.runs) ? value.runs : [];
  const entries = [];
  for (const run of runs) {
    if (!run || typeof run !== "object" || Array.isArray(run)) continue;
    if (typeof run.runId !== "string" || !run.runId) continue;
    entries.push({ runId: run.runId, rawCents: readRawCents(run.cost) });
  }
  return { totalRawCents: readRawCents(value.cost), entries };
}
function readRawCents(cost) {
  if (!cost || typeof cost !== "object" || Array.isArray(cost)) return null;
  const raw = cost.rawCostCents;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}
function sumKnownRawCents(entries) {
  return entries.reduce((total, entry) => total + (entry.rawCents ?? 0), 0);
}
function attributeCursorTurnRawCents(before, after) {
  const knownRunIds = new Set(before.entries.map((entry) => entry.runId));
  let attributed = 0;
  let attributable = false;
  for (const entry of after.entries) {
    if (entry.rawCents === null || knownRunIds.has(entry.runId)) continue;
    attributed += entry.rawCents;
    attributable = true;
  }
  if (after.totalRawCents !== null) {
    const remainderAfter = after.totalRawCents - sumKnownRawCents(after.entries);
    const remainderBefore = before.totalRawCents === null ? 0 : before.totalRawCents - sumKnownRawCents(before.entries);
    if (remainderAfter - remainderBefore > 0) {
      attributed += remainderAfter - remainderBefore;
      attributable = true;
    }
  }
  return attributable ? attributed : null;
}
var COST_LOOKUP_RETRY_DELAYS_MS = [2e3, 2e3];
async function resolveCursorTurnCostUsd(deps) {
  if (!deps.before) return void 0;
  for (let attempt = 0; ; attempt++) {
    const after = await deps.fetchAfter();
    const rawCents = after ? attributeCursorTurnRawCents(deps.before, after) : null;
    if (rawCents !== null) {
      return Math.round(rawCents / 100 * 1e6) / 1e6;
    }
    const delayMs = COST_LOOKUP_RETRY_DELAYS_MS[attempt];
    if (delayMs === void 0) return void 0;
    await deps.sleep(delayMs);
  }
}
var ZERO_USAGE = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0
};
function readNum(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
async function runTurnWithResourceExhaustedRetries(deps) {
  for (let attempt = 0; ; attempt++) {
    const retryDelayMs = RESOURCE_EXHAUSTED_RETRY_DELAYS_MS[attempt];
    let outcome;
    try {
      outcome = await deps.runTurn();
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      if (!isResourceExhaustedMessage(messageText) || retryDelayMs === void 0 || deps.aborted()) {
        throw error;
      }
      outcome = {
        isError: true,
        resultText: messageText,
        durationMs: 0,
        usage: ZERO_USAGE
      };
    }
    if (!outcome.isError || !isResourceExhaustedMessage(outcome.resultText)) {
      return outcome;
    }
    if (retryDelayMs === void 0 || deps.aborted()) {
      return { ...outcome, resultText: RESOURCE_EXHAUSTED_CHAT_MESSAGE };
    }
    deps.onRetry(retryDelayMs, attempt);
    await deps.sleep(retryDelayMs);
  }
}
function readUsageTokens(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    inputTokens: readNum(value.inputTokens),
    outputTokens: readNum(value.outputTokens),
    cacheReadTokens: readNum(value.cacheReadTokens),
    cacheWriteTokens: readNum(value.cacheWriteTokens)
  };
}
async function runCursorSdkAttempt(sessionMode, overrides = {}) {
  beginSdkAttempt(
    "runCursorSdkAttempt",
    sessionMode,
    () => cursorAgentStartupActivity(sessionMode)
  );
  let attemptOutput = "";
  let lastMessageAt = Date.now();
  let compactionInFlight = false;
  let timedOutForNoOutput = false;
  let timedOutForMaxRuntime = false;
  let sawResult = false;
  let resultIsError = false;
  let attemptErrorMessage = "";
  let lastStreamUsage = null;
  let activeRun = null;
  const cancelRun = () => {
    if (!activeRun) return;
    activeRun.cancel().catch(() => {
    });
  };
  const sdk = await loadCursorSdk();
  const sqlite = await loadCursorSdkSqlite();
  mkdirSync7(CURSOR_SDK_STORE_DIR, { recursive: true });
  const store4 = await sqlite.SqliteLocalAgentStore.open({
    workspaceRef: AGENT_CWD,
    stateRoot: CURSOR_SDK_STORE_DIR
  });
  const options = {
    apiKey: (process.env.CURSOR_API_KEY || "").trim(),
    model: await resolveCursorModelSelection(sdk),
    local: { cwd: AGENT_CWD, store: store4 },
    ...READ_ONLY_AGENT ? { tools: ["read", "grep", "glob", "ls"] } : {},
    ...Object.keys(evaMcpServers).length > 0 ? { mcpServers: evaMcpServers } : {}
  };
  const persistAgentId = (agentId) => {
    callbackState.activeCursorSessionId = agentId;
    writeCursorSessionState();
    syncCursorStateToPersist();
  };
  const createFreshAgent = async () => {
    updateThinkingStep(
      "Starting a fresh Cursor agent...",
      "Creating a clean model context..."
    );
    const create = () => waitForCursorPhase({
      task: sdk.Agent.create(options),
      phase: "creating a fresh agent",
      timeoutMs: CURSOR_AGENT_SETUP_TIMEOUT_MS
    });
    let created;
    try {
      created = await create();
    } catch (error) {
      if (!(error instanceof Error) || !shouldRetryStalledCursorCreate(error)) {
        throw error;
      }
      log(
        "runCursorSdkAttempt: fresh agent creation stalled \\u2014 retrying once (" + error.message + ")"
      );
      recordSdkRetry(error.message);
      created = await create();
    }
    persistAgentId(created.agentId);
    return created;
  };
  const resumeSavedAgent = async (savedSessionId) => {
    updateThinkingStep(
      "Restoring Cursor context...",
      "Opening the saved agent..."
    );
    const resumed = await waitForCursorPhase({
      task: sdk.Agent.resume(savedSessionId, options),
      phase: "restoring saved context",
      timeoutMs: CURSOR_AGENT_SETUP_TIMEOUT_MS
    });
    persistAgentId(resumed.agentId);
    return resumed;
  };
  let resumedExistingAgent = false;
  let agent;
  if (sessionMode.mode === "resume" && sessionMode.sessionId) {
    try {
      agent = await resumeSavedAgent(sessionMode.sessionId);
      resumedExistingAgent = true;
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      if (error instanceof Error && canReplaceCursorAgent(error)) {
        log(
          "runCursorSdkAttempt: saved agent gone \\u2014 starting a fresh agent (" + messageText + ")"
        );
        recordSdkRetry("resume failed: " + messageText);
        agent = await createFreshAgent();
      } else {
        log(
          "runCursorSdkAttempt: resume failed \\u2014 retrying the saved agent (" + messageText + ")"
        );
        recordSdkRetry("resume failed: " + messageText);
        try {
          agent = await resumeSavedAgent(sessionMode.sessionId);
          resumedExistingAgent = true;
        } catch (retryError) {
          if (retryError instanceof Error && canReplaceCursorAgent(retryError)) {
            const retryMessageText = retryError.message;
            log(
              "runCursorSdkAttempt: saved agent gone on retry \\u2014 starting a fresh agent (" + retryMessageText + ")"
            );
            recordSdkRetry("resume retry failed: " + retryMessageText);
            agent = await createFreshAgent();
          } else {
            throw retryError;
          }
        }
      }
    }
  } else {
    agent = await createFreshAgent();
  }
  const combinedPrompt = withSystemPrompt(
    overrides.promptText ?? readTurnPrompt()
  );
  const healthTimer = setInterval(() => {
    const now = Date.now();
    if (now - callbackState.activeAttemptStartedAt > MAX_TOTAL_RUNTIME_MS) {
      timedOutForMaxRuntime = true;
      log("runCursorSdkAttempt: max runtime exceeded \\u2014 cancelling run");
      cancelRun();
      return;
    }
    if (callbackState.inFlightToolUses > 0 || compactionInFlight) {
      lastMessageAt = now;
    }
    if (!sawResult && now - lastMessageAt > CURSOR_POST_EVENT_SILENCE_TIMEOUT_MS) {
      timedOutForNoOutput = true;
      log("runCursorSdkAttempt: no SDK events \\u2014 cancelling run");
      cancelRun();
    }
  }, NO_OUTPUT_CHECK_INTERVAL_MS);
  const pushLine = (line) => {
    emitParsedStreamLine(line);
    attemptOutput = trimBufferHead(attemptOutput + line);
  };
  const readCostSnapshot = async (activeAgent) => {
    try {
      return readCursorCostSnapshot(await activeAgent.getUsage());
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      log(
        "runCursorSdkAttempt: getUsage failed \\u2014 turn cost unavailable (" + messageText + ")"
      );
      return null;
    }
  };
  const runTurn = async (activeAgent, agentIsFresh) => {
    const costBefore = agentIsFresh ? Promise.resolve(EMPTY_CURSOR_COST_SNAPSHOT) : readCostSnapshot(activeAgent);
    updateThinkingStep(
      "Waiting for Cursor...",
      "Starting the Grok model run..."
    );
    const run = await waitForCursorPhase({
      task: activeAgent.send(combinedPrompt, {
        local: { force: true }
      }),
      phase: "starting the model run",
      timeoutMs: CURSOR_SEND_START_TIMEOUT_MS,
      onTimeout: () => activeAgent.close()
    });
    activeRun = run;
    updateThinkingStep("Waiting for Grok...", "The model is thinking...");
    const messages = run.stream()[Symbol.asyncIterator]();
    let sawVisibleActivity = false;
    lastMessageAt = Date.now();
    compactionInFlight = false;
    while (true) {
      const phase = sawVisibleActivity ? "waiting for the next model event" : "waiting for the first model event";
      const next = await waitForCursorPhase({
        task: messages.next(),
        phase,
        timeoutMs: cursorEventWaitTimeoutMs({
          sawVisibleActivity,
          lastEventAt: lastMessageAt,
          now: Date.now(),
          toolInFlight: callbackState.inFlightToolUses > 0,
          compactionInFlight
        }),
        onTimeout: () => {
          timedOutForNoOutput = true;
          cancelRun();
        }
      });
      if (next.done) break;
      const message = next.value;
      if (cursorEventHasVisibleActivity(message.type)) {
        sawVisibleActivity = true;
      }
      const compactionPhase = cursorCompactionEventPhase(message.type);
      if (compactionPhase !== null) {
        compactionInFlight = compactionPhase === "started";
      }
      lastMessageAt = Date.now();
      pushLine(JSON.stringify(message) + "\\n");
      if (message.type === "usage") {
        lastStreamUsage = readUsageTokens(message.usage) ?? lastStreamUsage;
      }
      if (timedOutForMaxRuntime || timedOutForNoOutput) break;
    }
    const result = await waitForCursorPhase({
      task: run.wait(),
      phase: "finishing the model run",
      timeoutMs: CURSOR_RESULT_SETTLE_TIMEOUT_MS,
      onTimeout: cancelRun
    });
    const costUsd = await resolveCursorTurnCostUsd({
      before: await costBefore,
      fetchAfter: () => readCostSnapshot(activeAgent),
      sleep: (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs))
    });
    return {
      isError: result.status !== "finished",
      resultText: typeof result.result === "string" && result.result ? result.result : result.error && typeof result.error.message === "string" ? result.error.message : "",
      durationMs: readNum(result.durationMs),
      usage: readUsageTokens(result.usage) ?? lastStreamUsage ?? ZERO_USAGE,
      ...costUsd === void 0 ? {} : { costUsd }
    };
  };
  const emitTurnResult = (outcome) => {
    const syntheticResult = {
      type: "result",
      is_error: outcome.isError,
      result: outcome.resultText,
      duration_ms: outcome.durationMs,
      ...outcome.costUsd === void 0 ? {} : { total_cost_usd: outcome.costUsd },
      usage: {
        input_tokens: outcome.usage.inputTokens,
        output_tokens: outcome.usage.outputTokens,
        cache_read_input_tokens: outcome.usage.cacheReadTokens,
        cache_creation_input_tokens: outcome.usage.cacheWriteTokens
      }
    };
    pushLine(JSON.stringify(syntheticResult) + "\\n");
    sawResult = true;
    resultIsError = outcome.isError;
  };
  const runTurnWithRetries = async (activeAgent, agentIsFresh) => {
    emitTurnResult(
      await runTurnWithResourceExhaustedRetries({
        runTurn: () => runTurn(activeAgent, agentIsFresh),
        aborted: () => timedOutForMaxRuntime || timedOutForNoOutput,
        onRetry: (retryDelayMs, attempt) => {
          log(
            "runCursorSdkAttempt: resource_exhausted \\u2014 retrying in " + retryDelayMs + "ms (attempt " + (attempt + 1) + " of " + (RESOURCE_EXHAUSTED_RETRY_DELAYS_MS.length + 1) + ")"
          );
          recordSdkRetry(
            "resource_exhausted \\u2014 waiting " + retryDelayMs + "ms before retry"
          );
          updateThinkingStep(
            "Cursor is rate-limited...",
            "Retrying in " + Math.round(retryDelayMs / 1e3) + "s..."
          );
        },
        sleep: (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs))
      })
    );
  };
  const resetForRecovery = (failedAgent) => {
    try {
      failedAgent.close();
    } catch {
    }
    activeRun = null;
    timedOutForNoOutput = false;
    lastMessageAt = Date.now();
    compactionInFlight = false;
  };
  try {
    try {
      await runTurnWithRetries(agent, !resumedExistingAgent);
    } catch (error) {
      if (!resumedExistingAgent || !(error instanceof Error)) {
        throw error;
      }
      const savedSessionId = callbackState.activeCursorSessionId || sessionMode.sessionId;
      if (canReplaceCursorAgent(error)) {
        log(
          "runCursorSdkAttempt: saved agent gone mid-run \\u2014 starting a fresh agent (" + error.message + ")"
        );
        recordSdkRetry(error.message);
        resetForRecovery(agent);
        pushNoticeStep(
          "Started a fresh Cursor agent",
          "The saved agent could not be restored, so Eva recovered with a clean context."
        );
        agent = await createFreshAgent();
        await runTurnWithRetries(agent, true);
      } else if (shouldRetryStalledCursorResume(error) && savedSessionId) {
        log(
          "runCursorSdkAttempt: resumed agent run stalled \\u2014 retrying the same agent (" + error.message + ")"
        );
        recordSdkRetry(error.message);
        resetForRecovery(agent);
        pushNoticeStep(
          "Retrying the saved Cursor agent",
          "The run stalled before any output, so Eva reopened the same agent to keep its context."
        );
        try {
          agent = await resumeSavedAgent(savedSessionId);
          await runTurnWithRetries(agent, false);
        } catch (retryError) {
          if (retryError instanceof Error && canReplaceCursorAgent(retryError)) {
            log(
              "runCursorSdkAttempt: saved agent gone on stall retry \\u2014 starting a fresh agent (" + retryError.message + ")"
            );
            recordSdkRetry(retryError.message);
            resetForRecovery(agent);
            pushNoticeStep(
              "Started a fresh Cursor agent",
              "The saved agent could not be restored, so Eva recovered with a clean context."
            );
            agent = await createFreshAgent();
            await runTurnWithRetries(agent, true);
          } else {
            throw retryError;
          }
        }
      } else {
        throw error;
      }
    }
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const messageText = isResourceExhaustedMessage(rawMessage) ? RESOURCE_EXHAUSTED_CHAT_MESSAGE : rawMessage;
    attemptErrorMessage = messageText;
    log("runCursorSdkAttempt: run failed \\u2014 " + rawMessage);
    recordSdkAttemptFailure(rawMessage, { stderrMessage: messageText });
  } finally {
    clearInterval(healthTimer);
    try {
      agent.close();
    } catch {
    }
    try {
      await store4.dispose();
    } catch {
    }
  }
  return finishSdkAttempt({
    name: "runCursorSdkAttempt",
    sawResult,
    resultIsError,
    timedOutForNoOutput,
    timedOutForMaxRuntime,
    output: attemptOutput,
    errorLabel: "runError",
    errorMessage: attemptErrorMessage
  });
}
function cursorAgentStartupActivity(sessionMode) {
  return sessionMode.mode === "resume" ? {
    label: "Resuming Cursor agent...",
    detail: "Restoring saved context..."
  } : {
    label: "Creating Cursor agent...",
    detail: "Creating a new model context..."
  };
}

// packages/backend/callback-src/providers/cursorSdkDaemon.ts
var IDLE_EXIT_MS3 = DAEMON_CLAIM_POLL_TIMING.idleExitMs;
var PROMPT_POLL_INTERVAL_MS2 = DAEMON_CLAIM_POLL_TIMING.fastPollIntervalMs;
var WATCHDOG_TICK_MS2 = 5e3;
var TURN_HARD_TIMEOUT_MS = MAX_TOTAL_RUNTIME_MS + 5 * 60 * 1e3;
var CANCEL_SETTLE_TIMEOUT_MS2 = 3e4;
var CURSOR_TURN_WORKER_FILE_PREFIX = "/tmp/eva-cursor-turn-";
var CURSOR_TURN_WORKER_HEAP_MB = 8192;
var CURSOR_TURN_WORKER_OOM_SCORE = "300";
var daemonPaths2 = resolveDaemonPaths();
var supervisor3 = new DaemonSupervisor();
var callbackRefreshDeferralLogged2 = false;
var turnStartedAtMs2 = 0;
var lastIdleActivityAtMs2 = Date.now();
var cancelRequestedAtMs = 0;
var abortActiveTurn = null;
function cursorTurnWorkerEntryPath() {
  const entryPath = process.argv[1];
  if (!entryPath) {
    throw new Error(
      "Cursor turn worker could not resolve the callback entrypoint"
    );
  }
  return entryPath;
}
function readCursorTurnWorkerClaim() {
  if (!CURSOR_TURN_WORKER_PROMPT_FILE) {
    throw new Error("Cursor turn worker prompt file is missing");
  }
  const prompt = readFileSync10(CURSOR_TURN_WORKER_PROMPT_FILE, "utf8");
  if (!CURSOR_TURN_WORKER_TURN_ID || CURSOR_TURN_WORKER_LEASE_GENERATION <= 0) {
    throw new Error("Cursor turn worker received an invalid durable lease");
  }
  return {
    prompt,
    attachmentUrls: [],
    interactionMode: "default",
    turnLease: {
      turnId: CURSOR_TURN_WORKER_TURN_ID,
      leaseGeneration: CURSOR_TURN_WORKER_LEASE_GENERATION
    }
  };
}
function cursorTurnWorkerFailureMessage(outcome) {
  if (outcome.status === "spawn_error") {
    return "Cursor turn worker could not start: " + outcome.message;
  }
  const exit = outcome.signal !== null ? \`signal \${outcome.signal}\` : \`exit code \${String(outcome.code)}\`;
  const oom = outcome.signal === "SIGABRT" || outcome.code === 134;
  return oom ? \`Cursor turn worker ran out of memory (\${exit}). The daemon remained healthy and is ready for the next message.\` : \`Cursor turn worker stopped unexpectedly (\${exit}). The daemon remained healthy and is ready for the next message.\`;
}
function waitForCursorTurnWorker(child) {
  return new Promise((resolve) => {
    child.once("error", (error) => {
      resolve({ status: "spawn_error", message: error.message });
    });
    child.once("exit", (code2, signal) => {
      resolve({ status: "exited", code: code2, signal });
    });
  });
}
function buildCursorTurnWorkerEnv(baseEnv, mcpHandoffEnv, turn, promptFile) {
  const workerEnv = {
    ...baseEnv,
    ...mcpHandoffEnv,
    EVA_CURSOR_TURN_WORKER_PROMPT_FILE: promptFile,
    EVA_CURSOR_TURN_WORKER_TURN_ID: turn.turnLease.turnId,
    EVA_CURSOR_TURN_WORKER_LEASE_GENERATION: String(
      turn.turnLease.leaseGeneration
    )
  };
  return workerEnv;
}
function spawnCursorTurnWorker(turn, promptFile) {
  const workerEnv = buildCursorTurnWorkerEnv(
    process.env,
    evaMcpWorkerHandoffEnv,
    turn,
    promptFile
  );
  const child = spawn3(
    process.execPath,
    [
      \`--max-old-space-size=\${CURSOR_TURN_WORKER_HEAP_MB}\`,
      cursorTurnWorkerEntryPath()
    ],
    {
      cwd: process.cwd(),
      env: workerEnv,
      stdio: "inherit"
    }
  );
  if (child.pid !== void 0) {
    writeOomScoreAdj(child.pid, CURSOR_TURN_WORKER_OOM_SCORE);
  }
  return child;
}
function resetTurnState3() {
  resetDaemonTurnStreamingState();
}
async function finalizeTurn3(attempt) {
  await drainStreamingAndCompleteSteps();
  const resultEvent = extractResultEvent(attempt.output);
  const { success, error } = resolveProviderAttemptOutcome(
    attempt,
    resultEvent
  );
  const completionArgs = buildTurnCompletionPayload({
    success,
    result: resultEvent?.result ?? callbackState.rawOutput,
    error,
    activityLog: serializeFinalSteps(
      callbackState.accumulatedSteps,
      resultEvent?.result ?? ""
    ),
    resultEvent
  });
  appendClaimedTurnCompletion(completionArgs);
  if (await reconcileStreamingAndPersist()) return;
  await deliverCompletionWithMedia(completionArgs);
  syncCursorStateToPersist();
  log("cursor daemon: turn finalized success=" + success);
}
async function failTurnAndExit2(error) {
  log("cursor daemon: failing turn \\u2014 " + error);
  persistTurnWork();
  try {
    await postClaimedTurnFailureCompletion({ error, activityLog: null });
  } catch {
  }
  cleanOwnedMarkers(daemonPaths2);
  await stopStreamingLoops();
  process.exit(1);
}
function startTurnWatchdog2() {
  const timer = setInterval(() => {
    const now = Date.now();
    if (supervisor3.isCancellationInFlight) {
      if (now - cancelRequestedAtMs > CANCEL_SETTLE_TIMEOUT_MS2) {
        log("cursor daemon: cancelled turn did not settle in time \\u2014 exiting");
        cleanOwnedMarkers(daemonPaths2);
        process.exit(1);
      }
      return;
    }
    if (supervisor3.phase !== "running") return;
    if (now - turnStartedAtMs2 > TURN_HARD_TIMEOUT_MS) {
      supervisor3.beginFinalizing();
      abortActiveTurn?.();
      void failTurnAndExit2(TURN_MAX_RUNTIME_ERROR);
    }
  }, WATCHDOG_TICK_MS2);
  timer.unref?.();
}
async function claimAndRoute2() {
  const claimed = await requestTurnClaim({
    model: MODEL,
    acceptTurn: supervisor3.phase === "idle" && supervisor3.pendingClaim === null
  });
  if (readCancelRequested(claimed)) handleCancelRequested2();
  const turn = readClaimedTurn(claimed);
  if (turn !== null) {
    await materializeTurnAttachments(turn);
    lastIdleActivityAtMs2 = Date.now();
    routeClaimedTurn({
      turn,
      hasActiveRealTurn: supervisor3.currentTurn !== null,
      isCancellationInFlight: supervisor3.isCancellationInFlight,
      park: () => supervisor3.parkClaim(turn),
      logPrefix: "cursor daemon"
    });
  }
}
function startClaimWatcher2() {
  const claimGate = openClaimGate();
  void (async () => {
    while (!supervisor3.isStopping) {
      if (callbackScriptWentStale()) supervisor3.noticeRefresh();
      const refreshDecision = supervisor3.decideRefresh({
        watchedTurnActive: supervisor3.currentTurn !== null,
        backgroundAgentCount: 0,
        sdkMessagePending: false
      });
      if (refreshDecision.action === "defer") {
        if (!callbackRefreshDeferralLogged2) {
          callbackRefreshDeferralLogged2 = true;
          log(
            "cursor daemon: callback script updated on disk \\u2014 deferring respawn until active work settles (" + refreshDecision.blocker + ")"
          );
        }
        await sleep(PROMPT_POLL_INTERVAL_MS2);
        continue;
      }
      if (refreshDecision.action === "exit") {
        log(
          "cursor daemon: callback script updated on disk \\u2014 exiting for respawn"
        );
        supervisor3.stop();
        return;
      }
      const claimIsDue = claimGate.shouldClaim();
      try {
        if (claimIsDue) await supervisor3.whileClaiming(claimAndRoute2);
      } catch {
      }
      await claimGate.sleep(
        selectClaimPollIntervalMs({
          busy: supervisor3.hasWork,
          lastIdleActivityAtMs: lastIdleActivityAtMs2
        })
      );
    }
  })();
}
function handleCancelRequested2() {
  if (supervisor3.currentTurn === null) {
    log("cursor daemon: cancelRequested with no active turn \\u2014 ignored");
    return;
  }
  if (!supervisor3.beginCancellation()) return;
  cancelRequestedAtMs = Date.now();
  log("cursor daemon: cancel requested \\u2014 cancelling the in-flight run");
  abortActiveTurn?.();
}
async function executeClaimedTurn(turn) {
  log("cursor turn worker: turn started");
  try {
    if (!process.env.CURSOR_API_KEY?.trim()) {
      throw new Error(
        "CURSOR_API_KEY is missing in the sandbox environment \\u2014 the Cursor SDK cannot authenticate"
      );
    }
    const sessionMode = prepareCursorSessionState();
    const attempt = await runCursorSdkAttempt(sessionMode, {
      promptText: turn.prompt
    });
    await finalizeTurn3(attempt);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log("cursor daemon: turn failed \\u2014 " + message);
    try {
      await drainStreamingAndCompleteSteps();
      if (await reconcileStreamingAndPersist()) return;
      const completionArgs = buildTurnCompletionPayload({
        success: false,
        result: null,
        error: appendDiagnosticTail(message),
        activityLog: serializeSteps(callbackState.accumulatedSteps)
      });
      appendClaimedTurnCompletion(completionArgs);
      await deliverCompletionWithMedia(completionArgs);
    } catch {
    }
  }
}
async function runCursorTurnWorker() {
  const turn = readCursorTurnWorkerClaim();
  resetTurnState3();
  startClaimedTurn(turn);
  try {
    preloadCursorSdk();
    const [preflightOk2] = await Promise.all([
      runPreflightHeartbeat(),
      refreshDaemonGithubTokenFromEnv()
    ]);
    if (!preflightOk2) {
      throw new Error("Cursor turn worker preflight failed");
    }
    startStreamingLoops();
    await executeClaimedTurn(turn);
  } finally {
    await stopStreamingLoops();
    finishClaimedTurn();
  }
}
async function reportCursorTurnWorkerFailure(outcome) {
  const error = cursorTurnWorkerFailureMessage(outcome);
  log("cursor daemon: " + error);
  persistTurnWork();
  await postClaimedTurnFailureCompletion({ error, activityLog: null });
}
async function runClaimedTurn(turn) {
  const promptFile = CURSOR_TURN_WORKER_FILE_PREFIX + String(process.pid) + "-" + String(Date.now()) + ".txt";
  if (!supervisor3.startTurn({ kind: "worker" })) {
    throw new Error("cursor daemon: could not enter running state");
  }
  turnStartedAtMs2 = Date.now();
  callbackState.activeAttemptStartedAt = turnStartedAtMs2;
  log("cursor daemon: starting isolated turn worker");
  try {
    writeFileSync12(promptFile, turn.prompt);
    startClaimedTurn(turn);
    const child = spawnCursorTurnWorker(turn, promptFile);
    abortActiveTurn = () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
      }
    };
    const outcome = await waitForCursorTurnWorker(child);
    if (supervisor3.isCancellationInFlight) {
      log("cursor daemon: cancelled worker settled \\u2014 no completion posted");
      return;
    }
    supervisor3.beginFinalizing();
    if (outcome.status === "exited" && outcome.code === 0 && outcome.signal === null) {
      log("cursor daemon: isolated turn worker finished");
      return;
    }
    try {
      await reportCursorTurnWorkerFailure(outcome);
    } catch (error) {
      log(
        "cursor daemon: worker failure completion could not be delivered \\u2014 " + (error instanceof Error ? error.message : String(error))
      );
    }
  } finally {
    abortActiveTurn = null;
    finishClaimedTurn();
    supervisor3.settleTurn();
    lastIdleActivityAtMs2 = Date.now();
    try {
      unlinkSync2(promptFile);
    } catch {
    }
  }
}
async function runCursorDaemon() {
  if (!CLAIM_MUTATION) {
    log("cursor daemon: CLAIM_MUTATION env is required in daemon mode");
    process.exit(1);
  }
  await bootWarmDaemon({
    paths: daemonPaths2,
    logPrefix: "cursor daemon",
    hasActiveWork: () => supervisor3.hasWork,
    onDeposedIdle: () => {
      process.exit(0);
    }
  });
  log(
    "runCursorDaemon started (entityId=" + (ENTITY_ID ?? "none") + ", model=" + MODEL + ")"
  );
  startTurnWatchdog2();
  startClaimWatcher2();
  try {
    while (!supervisor3.isStopping) {
      const turn = supervisor3.takeClaim();
      if (turn !== null) {
        await runClaimedTurn(turn);
        continue;
      }
      if (!supervisor3.hasWork && Date.now() - lastIdleActivityAtMs2 > IDLE_EXIT_MS3) {
        log("cursor daemon: idle timeout \\u2014 exiting");
        break;
      }
      await sleep(PROMPT_POLL_INTERVAL_MS2);
    }
  } finally {
    supervisor3.stop();
    cleanOwnedMarkers(daemonPaths2);
  }
  process.exit(0);
}

// packages/backend/callback-src/runtime/recordingHelper.ts
import { chmodSync, rmSync, writeFileSync as writeFileSync13 } from "fs";

// packages/shared/src/recordingChapters.ts
var RECORDING_HELPER_PATH = "/tmp/eva-record";

// packages/backend/callback-src/runtime/recordingHelper.ts
var RECORDING_HELPER_SCRIPT = \`#!/usr/bin/env bash
set -u
STATE="\\\${EVA_RECORD_STATE:-/tmp/eva-record.state}"

fail() {
  echo "eva-record: \$1" >&2
  exit 2
}

# The wall clock of a sandbox can jump by a second; the uptime counter cannot.
uptime_ms() {
  read -r UPTIME _ < /proc/uptime
  echo "\$(( 10#\\\${UPTIME/./} * 10 ))"
}

load_recording() {
  [ -f "\$STATE" ] || fail "no recording is running. Run: eva-record start /absolute/path.webm"
  { read -r STARTED_MS; read -r VIDEO; } < "\$STATE"
}

add_chapter() {
  jq -cn --argjson ms "\$(( \$(uptime_ms) - STARTED_MS ))" --arg title "\$1" --arg result "\$2" \\\\
    '{at: (\$ms / 1000), title: \$title} + (if \$result == "" then {} else {result: \$result} end)' \\\\
    >> "\\\${VIDEO%.*}.chapters.jsonl"
}

COMMAND="\\\${1:-}"
[ \$# -gt 0 ] && shift
case "\$COMMAND" in
  start)
    VIDEO="\\\${1:-}"
    case "\$VIDEO" in /*.webm|/*.mp4) ;; *) fail "start needs an absolute .webm or .mp4 path" ;; esac
    shift
    rm -f "\\\${VIDEO%.*}.chapters.jsonl" "\$STATE"
    agent-browser record start "\$VIDEO" --cursor "\$@" || exit \$?
    printf '%s\\\\n%s\\\\n' "\$(uptime_ms)" "\$VIDEO" > "\$STATE"
    ;;
  step)
    [ -n "\\\${1:-}" ] || fail "step needs a title"
    load_recording
    add_chapter "\$1" ""
    ;;
  check)
    [ -n "\\\${1:-}" ] || fail "check needs a title"
    TITLE="\$1"
    shift
    case "\\\${1:-}" in
      "") fail "check needs what to wait for, e.g. --text 'Saved'" ;;
      *[!0-9]*) ;;
      *) fail "a delay is not a check. Wait for something on the page, e.g. --text 'Saved'" ;;
    esac
    load_recording
    if agent-browser wait --timeout 5000 "\$@"; then
      add_chapter "\$TITLE" passed
    else
      add_chapter "\$TITLE" failed
      exit 1
    fi
    ;;
  stop)
    rm -f "\$STATE"
    agent-browser record stop
    ;;
  *)
    fail "use start, step, check or stop"
    ;;
esac
\`;
function installRecordingHelper() {
  try {
    rmSync(RECORDING_HELPER_PATH, { force: true });
    writeFileSync13(RECORDING_HELPER_PATH, RECORDING_HELPER_SCRIPT);
    chmodSync(RECORDING_HELPER_PATH, 493);
  } catch (err) {
    log(\`[recording-helper] install failed: \${String(err)}\`);
  }
}

// packages/backend/callback-src/runtime/systemSkills.ts
import {
  existsSync as existsSync8,
  mkdirSync as mkdirSync8,
  readdirSync as readdirSync5,
  readFileSync as readFileSync11,
  rmSync as rmSync2,
  writeFileSync as writeFileSync14
} from "fs";
var SYSTEM_SKILLS_STATE_FILE = "/tmp/eva-system-skills.json";
var SYSTEM_SKILL_MARKER = "<!-- eva:system-skill -->";
var EXCLUDE_BEGIN = "# >>> eva-system-skills >>>";
var EXCLUDE_END = "# <<< eva-system-skills <<<";
var SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}\$/;
var SKILL_ROOTS = [".agents/skills", ".claude/skills"];
function parseSystemSkillsFile(raw) {
  const parsed = tryParseJsonObject(raw);
  if (!parsed) return null;
  const skills = parsed.skills;
  if (!Array.isArray(skills)) return null;
  const result = [];
  for (const entry of skills) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const name = entry.name;
    const stub = entry.stub;
    if (typeof name !== "string" || typeof stub !== "string") continue;
    if (!SKILL_NAME_PATTERN.test(name)) continue;
    result.push({ name, stub });
  }
  return result;
}
function renderExcludeContent(existing, names) {
  const lines = existing.replace(/\\r\\n/g, "\\n").split("\\n");
  const kept = [];
  let insideBlock = false;
  for (const line of lines) {
    if (line.trim() === EXCLUDE_BEGIN) {
      insideBlock = true;
      continue;
    }
    if (line.trim() === EXCLUDE_END) {
      insideBlock = false;
      continue;
    }
    if (!insideBlock) kept.push(line);
  }
  while (kept.length > 0 && kept[kept.length - 1]?.trim() === "") kept.pop();
  const preserved = kept.length > 0 ? \`\${kept.join("\\n")}
\` : "";
  if (names.length === 0) return preserved;
  const block = [
    EXCLUDE_BEGIN,
    ...names.flatMap((name) => SKILL_ROOTS.map((root) => \`/\${root}/\${name}/\`)),
    EXCLUDE_END,
    ""
  ].join("\\n");
  return \`\${preserved}\${block}\`;
}
function skillsRoots() {
  return SKILL_ROOTS.map((root) => \`\${WORK_DIR}/\${root}\`);
}
function isEvaStub(directory) {
  const skillFile = \`\${directory}/SKILL.md\`;
  if (!existsSync8(skillFile)) return false;
  try {
    return readFileSync11(skillFile, "utf8").includes(SYSTEM_SKILL_MARKER);
  } catch {
    return false;
  }
}
function writeStub(skill) {
  const directories = skillsRoots().map((root) => \`\${root}/\${skill.name}\`);
  const userOwned = directories.some(
    (directory) => existsSync8(\`\${directory}/SKILL.md\`) && !isEvaStub(directory)
  );
  if (userOwned) {
    log(\`[system-skills] \${skill.name} exists in the repo \\u2014 leaving it alone\`);
    return false;
  }
  for (const directory of directories) {
    mkdirSync8(directory, { recursive: true });
    writeFileSync14(\`\${directory}/SKILL.md\`, skill.stub);
  }
  return true;
}
function pruneStaleStubs(keep) {
  for (const root of skillsRoots()) {
    if (!existsSync8(root)) continue;
    for (const entry of readdirSync5(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (keep.has(entry.name)) continue;
      const directory = \`\${root}/\${entry.name}\`;
      if (!isEvaStub(directory)) continue;
      try {
        rmSync2(directory, { recursive: true, force: true });
        log(\`[system-skills] pruned \${directory}\`);
      } catch (err) {
        log(\`[system-skills] prune failed for \${directory}: \${String(err)}\`);
      }
    }
  }
}
function updateGitExclude(names) {
  const gitDir = \`\${WORK_DIR}/.git\`;
  if (!existsSync8(gitDir)) return;
  const infoDir = \`\${gitDir}/info\`;
  const excludeFile = \`\${infoDir}/exclude\`;
  const existing = existsSync8(excludeFile) ? readFileSync11(excludeFile, "utf8") : "";
  const next = renderExcludeContent(existing, names);
  if (next === existing) return;
  mkdirSync8(infoDir, { recursive: true });
  writeFileSync14(excludeFile, next);
}
function reconcileSystemSkills(skills) {
  const written = [];
  for (const skill of skills) {
    try {
      if (writeStub(skill)) written.push(skill.name);
    } catch (err) {
      log(\`[system-skills] write failed for \${skill.name}: \${String(err)}\`);
    }
  }
  pruneStaleStubs(new Set(written));
  updateGitExclude(written);
  log(
    \`[system-skills] materialized \${written.length}/\${skills.length}\` + (written.length > 0 ? \` (\${written.join(", ")})\` : "")
  );
}
function materializeSystemSkills() {
  try {
    if (!existsSync8(SYSTEM_SKILLS_STATE_FILE)) return;
    if (!existsSync8(WORK_DIR)) {
      log("[system-skills] no checkout yet \\u2014 skipping");
      return;
    }
    const skills = parseSystemSkillsFile(
      readFileSync11(SYSTEM_SKILLS_STATE_FILE, "utf8")
    );
    if (skills === null) {
      log("[system-skills] state file unreadable \\u2014 skipping");
      return;
    }
    reconcileSystemSkills(skills);
  } catch (err) {
    log(\`[system-skills] materialize failed: \${String(err)}\`);
  }
}

// packages/backend/callback-src/providers/opencodeServer.ts
import { spawn as spawn4 } from "child_process";
import {
  closeSync,
  existsSync as existsSync9,
  mkdirSync as mkdirSync9,
  openSync,
  readFileSync as readFileSync12,
  rmSync as rmSync3,
  statSync as statSync6,
  writeFileSync as writeFileSync15
} from "fs";
var SERVER_STATE_FILE = OPENCODE_RUNTIME_HOME_DIR + "/server.json";
var SERVER_LOCK_DIR = OPENCODE_RUNTIME_HOME_DIR + "/server.lock";
var SERVER_LOG_FILE = OPENCODE_RUNTIME_HOME_DIR + "/server.log";
var HEALTH_PROBE_TIMEOUT_MS = 3e3;
var STARTUP_PROBE_TIMEOUT_MS = 250;
var STARTUP_TIMEOUT_MS = 6e4;
var HEALTH_POLL_INTERVAL_MS = 50;
var LOCK_STALE_MS = 9e4;
var LOG_TAIL_BYTES = 4e3;
var opencodeServerBaseUrl = "http://127.0.0.1:" + String(OPENCODE_SERVER_PORT);
function readOpencodeServerLogTail(maxBytes = LOG_TAIL_BYTES) {
  try {
    const contents = readFileSync12(SERVER_LOG_FILE, "utf8");
    return contents.length > maxBytes ? contents.slice(-maxBytes) : contents;
  } catch {
    return "";
  }
}
async function probeHealth(timeoutMs = HEALTH_PROBE_TIMEOUT_MS) {
  try {
    const response = await fetch(opencodeServerBaseUrl + "/config", {
      signal: AbortSignal.timeout(timeoutMs)
    });
    return response.ok;
  } catch {
    return false;
  }
}
function readRecordedPid() {
  try {
    const parsed = tryParseJsonObject(readFileSync12(SERVER_STATE_FILE, "utf8"));
    if (!parsed) return 0;
    return typeof parsed.pid === "number" && parsed.pid > 0 ? parsed.pid : 0;
  } catch {
    return 0;
  }
}
function killRecordedServer() {
  const pid = readRecordedPid();
  if (!pid) return;
  let cmdline = "";
  try {
    cmdline = readFileSync12("/proc/" + String(pid) + "/cmdline", "utf8");
  } catch {
    return;
  }
  if (!cmdline.includes("opencode")) return;
  try {
    process.kill(pid, "SIGKILL");
    log("opencode server pid=" + String(pid) + " was unhealthy \\u2014 killed");
  } catch {
  }
}
function spawnServer() {
  const logFd = openSync(SERVER_LOG_FILE, "a");
  try {
    const child = spawn4(
      opencodeCommand,
      [
        "serve",
        "--hostname=127.0.0.1",
        "--port=" + String(OPENCODE_SERVER_PORT)
      ],
      {
        cwd: AGENT_CWD,
        env: { ...process.env },
        detached: true,
        stdio: ["ignore", logFd, logFd]
      }
    );
    child.unref();
    const pid = child.pid ?? 0;
    writeOomScoreAdj(pid, "300");
    writeFileSync15(
      SERVER_STATE_FILE,
      JSON.stringify({ pid, port: OPENCODE_SERVER_PORT })
    );
    return pid;
  } finally {
    closeSync(logFd);
  }
}
async function waitForHealth(pid) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await probeHealth(STARTUP_PROBE_TIMEOUT_MS)) return;
    if (pid && !pidAlive(pid)) {
      throw new Error(
        "opencode serve exited during startup. Server log tail:\\n" + readOpencodeServerLogTail()
      );
    }
    await sleep(HEALTH_POLL_INTERVAL_MS);
  }
  throw new Error(
    "opencode serve did not become healthy on " + opencodeServerBaseUrl + " within " + String(STARTUP_TIMEOUT_MS) + "ms. Server log tail:\\n" + readOpencodeServerLogTail()
  );
}
function acquireStartupLock() {
  try {
    mkdirSync9(SERVER_LOCK_DIR);
    return true;
  } catch {
    try {
      const ageMs = Date.now() - statSync6(SERVER_LOCK_DIR).mtimeMs;
      if (ageMs > LOCK_STALE_MS) {
        rmSync3(SERVER_LOCK_DIR, { recursive: true, force: true });
        mkdirSync9(SERVER_LOCK_DIR);
        log("opencode server startup lock was stale \\u2014 reclaimed");
        return true;
      }
    } catch {
    }
    return false;
  }
}
function releaseStartupLock() {
  try {
    rmSync3(SERVER_LOCK_DIR, { recursive: true, force: true });
  } catch {
  }
}
async function ensureOpencodeServer() {
  mkdirSync9(OPENCODE_RUNTIME_HOME_DIR, { recursive: true });
  if (await probeHealth()) return opencodeServerBaseUrl;
  if (!acquireStartupLock()) {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await sleep(HEALTH_POLL_INTERVAL_MS);
      if (await probeHealth(STARTUP_PROBE_TIMEOUT_MS)) {
        return opencodeServerBaseUrl;
      }
      if (!existsSync9(SERVER_LOCK_DIR)) break;
    }
    if (await probeHealth()) return opencodeServerBaseUrl;
    releaseStartupLock();
    if (!acquireStartupLock()) {
      throw new Error(
        "could not acquire the opencode server startup lock. Server log tail:\\n" + readOpencodeServerLogTail()
      );
    }
  }
  try {
    if (await probeHealth()) return opencodeServerBaseUrl;
    killRecordedServer();
    const startedAt = Date.now();
    const pid = spawnServer();
    await waitForHealth(pid);
    log(
      "opencode serve ready on " + opencodeServerBaseUrl + " (pid=" + String(pid) + ", " + String(Date.now() - startedAt) + "ms)"
    );
    return opencodeServerBaseUrl;
  } finally {
    releaseStartupLock();
  }
}

// packages/backend/callback-src/providers/opencodeSdk.ts
var SDK_PACKAGE3 = "@opencode-ai/sdk";
var SDK_VERSION3 = "1.18.16";
var SDK_ENTRY_RELPATH2 = "/dist/client.js";
var IDLE_PROBE_AFTER_MS = 6e4;
var IDLE_PROBE_INTERVAL_MS = 15e3;
var IDLE_PROBE_STREAK = 2;
var LEFTOVER_POLL_MS = 100;
var LEFTOVER_TIMEOUT_MS = 1e4;
async function loadOpencodeSdk() {
  const mod = await import(resolvePinnedSdkEntry({
    packageName: SDK_PACKAGE3,
    version: SDK_VERSION3,
    entryRelPath: SDK_ENTRY_RELPATH2
  }));
  return mod;
}
function splitOpencodeModel(raw) {
  const separator = raw.indexOf("/");
  if (separator <= 0 || separator === raw.length - 1) {
    return { providerID: "", modelID: raw };
  }
  return {
    providerID: raw.slice(0, separator),
    modelID: raw.slice(separator + 1)
  };
}
function createPartEmitState() {
  return { emittedTextLength: /* @__PURE__ */ new Map(), emittedToolStatus: /* @__PURE__ */ new Map() };
}
function opencodePartToCliLine(part, state) {
  if (part.type === "text" || part.type === "reasoning") {
    const emitted = state.emittedTextLength.get(part.id) ?? 0;
    if (part.text.length <= emitted) return null;
    const delta = part.text.slice(emitted);
    state.emittedTextLength.set(part.id, part.text.length);
    return JSON.stringify({
      type: part.type,
      part: { ...part, text: delta },
      sessionID: part.sessionID
    });
  }
  if (part.type === "tool") {
    if (state.emittedToolStatus.get(part.id) === part.state.status) return null;
    state.emittedToolStatus.set(part.id, part.state.status);
    return JSON.stringify({
      type: "tool_use",
      part,
      sessionID: part.sessionID
    });
  }
  if (part.type === "step-start" || part.type === "step-finish") {
    return JSON.stringify({
      type: part.type === "step-start" ? "step_start" : "step_finish",
      part,
      sessionID: part.sessionID
    });
  }
  return null;
}
function opencodeEventSessionId(event) {
  const properties = event.properties;
  if (!properties) return "";
  return properties.part?.sessionID ?? properties.info?.sessionID ?? properties.sessionID ?? "";
}
function opencodeErrorMessage(error) {
  if (!error) return "";
  return error.data?.message || error.name || "Opencode error";
}
var ZERO_USAGE2 = {
  costUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  model: ""
};
function readTurnUsage(info) {
  return {
    costUsd: info.cost,
    inputTokens: info.tokens.input,
    outputTokens: info.tokens.output + info.tokens.reasoning,
    cacheReadTokens: info.tokens.cache.read,
    cacheWriteTokens: info.tokens.cache.write,
    model: info.modelID
  };
}
function readMessageText(parts) {
  let text = "";
  for (const part of parts) {
    if (part.type === "text") text += part.text;
  }
  return text;
}
function resultFailure(result) {
  return opencodeErrorMessage(result.error) || (result.response ? "HTTP " + String(result.response.status) : "no data");
}
async function ensureEvaMcpServers(client, servers = evaMcpServers) {
  const configured = Object.entries(servers);
  if (configured.length === 0) return;
  try {
    const status = await client.mcp.status();
    if (!status.data) {
      log("opencode mcp.status failed: " + resultFailure(status));
      return;
    }
    const known = status.data;
    await Promise.all(
      configured.filter(([name]) => !known[name]).map(async ([name, server]) => {
        const added = await client.mcp.add({
          body: {
            name,
            config: server.type === "stdio" ? {
              type: "local",
              command: [server.command, ...server.args],
              environment: server.env,
              enabled: true
            } : {
              type: "remote",
              url: server.url,
              headers: server.headers,
              enabled: true
            }
          }
        });
        log(
          added.data ? "opencode mcp server " + name + " registered (" + (added.data[name]?.status ?? "unknown") + ")" : "opencode mcp.add " + name + " failed: " + resultFailure(added)
        );
      })
    );
  } catch (error) {
    log(
      "opencode mcp registration failed: " + (error instanceof Error ? error.message : String(error))
    );
  }
}
function requireData(result, what) {
  if (result.data === void 0) {
    throw new Error("opencode " + what + " failed: " + resultFailure(result));
  }
  return result.data;
}
async function stopLeftoverTurn(client, sessionId, timeoutMs = LEFTOVER_TIMEOUT_MS) {
  let expired = false;
  const isBusy = async () => {
    const status = (await client.session.status()).data?.[sessionId];
    return status !== void 0 && status.type !== "idle";
  };
  const settle = async () => {
    if (!await isBusy()) return true;
    log("opencode session is still busy with an earlier turn \\u2014 aborting it");
    await client.session.abort({ path: { id: sessionId } });
    while (await isBusy()) {
      if (expired) return false;
      await sleep(LEFTOVER_POLL_MS);
    }
    return true;
  };
  return await Promise.race([
    settle(),
    sleep(timeoutMs).then(() => {
      expired = true;
      return false;
    })
  ]);
}
async function runOpencodeSdkAttempt(sessionMode) {
  beginSdkAttempt("runOpencodeSdkAttempt", sessionMode, () => ({
    label: "Starting Opencode agent...",
    detail: sessionMode.mode === "resume" ? "Restoring saved context..." : "Creating Opencode session..."
  }));
  let attemptOutput = "";
  let lastEventAt2 = Date.now();
  let watchdogClock = Date.now();
  let timedOutForNoOutput = false;
  let timedOutForMaxRuntime = false;
  let sawResult = false;
  let resultIsError = false;
  let attemptErrorMessage = "";
  const [sdk, baseUrl] = await Promise.all([
    loadOpencodeSdk(),
    ensureOpencodeServer()
  ]);
  const client = sdk.createOpencodeClient({
    baseUrl,
    directory: AGENT_CWD
  });
  const persistSessionId = (sessionId2) => {
    callbackState.activeOpencodeSessionId = sessionId2;
    writeOpencodeSessionState();
    syncOpencodeStateToPersist();
  };
  const createFreshSession = async () => {
    const created = requireData(
      await client.session.create(),
      "session.create"
    );
    if (created.version !== SDK_VERSION3) {
      log(
        "opencode server version " + created.version + " differs from the SDK pin " + SDK_VERSION3
      );
    }
    persistSessionId(created.id);
    return created.id;
  };
  let sessionId = "";
  if (sessionMode.mode === "resume" && sessionMode.sessionId) {
    const existing = await client.session.get({
      path: { id: sessionMode.sessionId }
    });
    if (existing.data) {
      sessionId = existing.data.id;
      persistSessionId(sessionId);
      if (!await stopLeftoverTurn(client, sessionId)) {
        await ensureOpencodeServer();
        if (!await stopLeftoverTurn(client, sessionId)) {
          throw new Error("The previous Opencode turn did not stop");
        }
      }
    } else {
      log(
        "runOpencodeSdkAttempt: session " + sessionMode.sessionId + " unknown to the server \\u2014 starting a fresh session"
      );
      recordSdkRetry("resume session not found: " + sessionMode.sessionId);
      sessionId = await createFreshSession();
    }
  } else {
    sessionId = await createFreshSession();
  }
  const mcpRegistered = ensureEvaMcpServers(client);
  const combinedPrompt = withSystemPrompt(readTurnPrompt());
  const model = splitOpencodeModel(normalizedOpencodeModel);
  const emitState = createPartEmitState();
  const streamAbort = new AbortController();
  let terminalReached = false;
  let resolveTerminal = () => {
  };
  const terminal = new Promise((resolve) => {
    resolveTerminal = resolve;
  });
  const markTerminal = () => {
    if (terminalReached) return;
    terminalReached = true;
    resolveTerminal();
  };
  const userMessageIds = /* @__PURE__ */ new Set();
  let assistantMessageId = "";
  let usage = ZERO_USAGE2;
  let turnErrorMessage = "";
  let sawSessionEvent = false;
  let idleProbeStreak = 0;
  let idleProbeInFlight = false;
  let lastIdleProbeAt = 0;
  const pushLine = (line) => {
    emitParsedStreamLine(line);
    attemptOutput = trimBufferHead(attemptOutput + line);
  };
  const emitPart = (part) => {
    const line = opencodePartToCliLine(part, emitState);
    if (line) pushLine(line + "\\n");
  };
  const abortSession = async () => {
    await client.session.abort({ path: { id: sessionId } });
  };
  const abortTurn = () => {
    abortSession().catch(() => {
    });
    markTerminal();
  };
  const probeSessionIdle = async () => {
    if (idleProbeInFlight || terminalReached || !sawSessionEvent) return;
    idleProbeInFlight = true;
    lastIdleProbeAt = Date.now();
    try {
      const status = await client.session.status();
      if (!status.data) return;
      const sessionStatus = status.data[sessionId];
      const idle = !sessionStatus || sessionStatus.type === "idle";
      idleProbeStreak = idle ? idleProbeStreak + 1 : 0;
      if (idleProbeStreak >= IDLE_PROBE_STREAK) {
        log(
          "runOpencodeSdkAttempt: server reports the session idle after an event gap \\u2014 finishing turn"
        );
        appendToRawLogFile(
          "[sdk-recover] session idle detected by status poll\\n"
        );
        markTerminal();
      }
    } catch {
    } finally {
      idleProbeInFlight = false;
    }
  };
  const healthTimer = setInterval(() => {
    const now = Date.now();
    if (terminalReached) return;
    if (callbackState.fatalHeartbeatErrorMessage) {
      attemptErrorMessage = callbackState.fatalHeartbeatErrorMessage;
      abortTurn();
      return;
    }
    if (now - callbackState.activeAttemptStartedAt > MAX_TOTAL_RUNTIME_MS) {
      timedOutForMaxRuntime = true;
      log("runOpencodeSdkAttempt: max runtime exceeded \\u2014 aborting turn");
      abortTurn();
      return;
    }
    if (callbackState.inFlightToolUses > 0) {
      watchdogClock = now;
    }
    if (now - lastEventAt2 > IDLE_PROBE_AFTER_MS && now - lastIdleProbeAt > IDLE_PROBE_INTERVAL_MS) {
      void probeSessionIdle();
    }
    if (now - watchdogClock > NO_OUTPUT_TIMEOUT_MS * 5) {
      timedOutForNoOutput = true;
      log("runOpencodeSdkAttempt: no SDK events \\u2014 aborting turn");
      abortTurn();
    }
  }, NO_OUTPUT_CHECK_INTERVAL_MS);
  const consumeEvents = async (stream) => {
    for await (const event of stream) {
      if (terminalReached) break;
      if (opencodeEventSessionId(event) !== sessionId) continue;
      lastEventAt2 = Date.now();
      watchdogClock = lastEventAt2;
      sawSessionEvent = true;
      idleProbeStreak = 0;
      const part = event.properties?.part;
      if (event.type === "message.part.updated" && part) {
        if (!userMessageIds.has(part.messageID)) emitPart(part);
        continue;
      }
      const info = event.properties?.info;
      if (event.type === "message.updated" && info?.role === "user") {
        userMessageIds.add(info.id);
        continue;
      }
      if (event.type === "message.updated" && info?.role === "assistant") {
        assistantMessageId = info.id;
        usage = readTurnUsage(info);
        if (info.error) turnErrorMessage = opencodeErrorMessage(info.error);
        continue;
      }
      if (event.type === "session.error") {
        turnErrorMessage = opencodeErrorMessage(event.properties?.error);
        continue;
      }
      if (event.type === "session.idle") {
        markTerminal();
        break;
      }
    }
  };
  let releaseRemoteTurn = () => {
  };
  try {
    const events = await client.event.subscribe({ signal: streamAbort.signal });
    const consumed2 = consumeEvents(events.stream);
    consumed2.catch(() => {
    });
    await mcpRegistered;
    releaseRemoteTurn = holdRemoteTurn(abortSession);
    const accepted = await client.session.promptAsync({
      path: { id: sessionId },
      body: {
        ...model.providerID ? { model } : {},
        parts: [{ type: "text", text: combinedPrompt }]
      }
    });
    if (accepted.error || accepted.response?.ok === false) {
      throw new Error(
        "opencode session.promptAsync failed: " + resultFailure(accepted)
      );
    }
    lastEventAt2 = Date.now();
    watchdogClock = lastEventAt2;
    await Promise.race([terminal, consumed2]);
    markTerminal();
    const finalMessage = assistantMessageId ? await client.session.message({
      path: { id: sessionId, messageID: assistantMessageId }
    }) : null;
    let resultText = "";
    const finalData = finalMessage?.data;
    if (finalData && finalData.info.role === "assistant") {
      for (const part of finalData.parts) emitPart(part);
      usage = readTurnUsage(finalData.info);
      if (finalData.info.error) {
        turnErrorMessage = opencodeErrorMessage(finalData.info.error);
      }
      resultText = readMessageText(finalData.parts);
    }
    resultIsError = Boolean(turnErrorMessage);
    pushLine(
      JSON.stringify({
        type: "result",
        is_error: resultIsError,
        result: resultText || turnErrorMessage,
        duration_ms: Date.now() - callbackState.activeAttemptStartedAt,
        total_cost_usd: usage.costUsd,
        model: usage.model || normalizedOpencodeModel,
        usage: {
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          cache_read_input_tokens: usage.cacheReadTokens,
          cache_creation_input_tokens: usage.cacheWriteTokens
        }
      }) + "\\n"
    );
    sawResult = true;
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    attemptErrorMessage = messageText;
    log("runOpencodeSdkAttempt: turn failed \\u2014 " + messageText);
    recordSdkAttemptFailure(messageText, {
      extraStderr: readOpencodeServerLogTail(1e3)
    });
  } finally {
    releaseRemoteTurn();
    clearInterval(healthTimer);
    markTerminal();
    streamAbort.abort();
  }
  return finishSdkAttempt({
    name: "runOpencodeSdkAttempt",
    sawResult,
    resultIsError,
    timedOutForNoOutput,
    timedOutForMaxRuntime,
    output: attemptOutput,
    errorLabel: "turnError",
    errorMessage: attemptErrorMessage
  });
}

// packages/backend/callback-src/providers/attempts.ts
function prepareProviderSessionState() {
  if (PROVIDER === "codex") return prepareCodexSessionState();
  if (PROVIDER === "opencode") return prepareOpencodeSessionState();
  if (PROVIDER === "cursor") return prepareCursorSessionState();
  return prepareClaudeSessionState();
}
function syncProviderStateToPersist(reason) {
  if (PROVIDER === "codex") {
    syncCodexStateToPersist();
    return;
  }
  if (PROVIDER === "opencode") {
    syncOpencodeStateToPersist();
    return;
  }
  if (PROVIDER === "cursor") {
    syncCursorStateToPersist();
    return;
  }
  syncClaudeStateToPersist(reason);
}
async function runClaudeAttempt(sessionMode) {
  return await runClaudeSdkAttempt(sessionMode);
}
async function runCodexAttempt(sessionMode) {
  return await runCodexSdkAttempt(sessionMode);
}
async function runOpencodeAttempt(sessionMode) {
  return await runOpencodeSdkAttempt(sessionMode);
}
async function runCursorAttempt(sessionMode) {
  if (!process.env.CURSOR_API_KEY?.trim()) {
    throw new Error(
      "CURSOR_API_KEY is missing in the sandbox environment \\u2014 the Cursor SDK cannot authenticate"
    );
  }
  return await runCursorSdkAttempt(sessionMode);
}
async function runProviderAttempt(sessionMode) {
  if (PROVIDER === "codex") return await runCodexAttempt(sessionMode);
  if (PROVIDER === "opencode") return await runOpencodeAttempt(sessionMode);
  if (PROVIDER === "cursor") return await runCursorAttempt(sessionMode);
  return await runClaudeAttempt(sessionMode);
}

// packages/backend/callback-src/index.ts
if (IS_CURSOR_TURN_WORKER) {
  try {
    await runCursorTurnWorker();
    process.exit(0);
  } catch (error) {
    log(
      "cursor turn worker failed: " + (error instanceof Error ? error.message : String(error))
    );
    process.exit(1);
  }
}
process.on("exit", (code2) => {
  writeDoneFile("unexpected-exit", {
    exitCode: typeof code2 === "number" ? code2 : null
  });
  try {
    if (callbackState.rawLogStream) callbackState.rawLogStream.end();
  } catch {
  }
});
try {
  unlinkSync3(READY_FILE);
} catch {
}
writeOomScoreAdj("self", "-600");
startMemoryGuard();
callbackState.lastStepType = "thinking";
materializeSystemSkills();
installRecordingHelper();
startBranchWatcher();
if (CLAIM_MUTATION) {
  if (PROVIDER === "claude") {
    await runSdkDaemon();
  }
  if (PROVIDER === "codex") {
    await runCodexAppServerDaemon();
  }
  if (PROVIDER === "cursor") {
    await runCursorDaemon();
  }
}
var preflightOk = await runPreflightHeartbeat();
if (!preflightOk) {
  writeDoneFile("preflight-failed");
  process.exit(1);
}
startStreamingLoops();
for (const d of [WORK_DIR + "/screenshots", WORK_DIR + "/recordings"]) {
  try {
    mkdirSync10(d, { recursive: true });
  } catch {
  }
}
await ensureGithubToken({
  convexUrl: CONVEX_URL,
  convexToken: CONVEX_TOKEN,
  repoId: REPO_ID
});
log(
  "entityId=" + ENTITY_ID + " provider=" + PROVIDER + " model=" + MODEL + " tools=" + ALLOWED_TOOLS + " sessionId=" + (process.env.CLAUDE_SESSION_ID || "none") + " mcp=" + (hasEvaMcpConfig ? "yes" : "no")
);
try {
  beginTurnCheckpoint();
  const initialSessionMode = prepareProviderSessionState();
  const firstAttempt = await runProviderAttempt(initialSessionMode);
  await flushStreaming({ force: true });
  let finalCode = firstAttempt.code;
  let finalTimedOutForNoOutput = Boolean(firstAttempt.timedOutForNoOutput);
  let finalTimedOutForMaxRuntime = Boolean(firstAttempt.timedOutForMaxRuntime);
  let finalTimedOutForFirstEvent = Boolean(firstAttempt.timedOutForFirstEvent);
  let finalTimedOutForFirstAssistant = Boolean(
    firstAttempt.timedOutForFirstAssistant
  );
  let finalTimedOutAfterFirstText = Boolean(
    firstAttempt.timedOutAfterFirstText
  );
  let finalTimedOutForZombie = Boolean(firstAttempt.timedOutForZombie);
  const finalTerminatedBySignal = firstAttempt.terminatedBySignal;
  const finalToolStallErrorMessage = firstAttempt.toolStallErrorMessage || "";
  let finalResultEvent = extractResultEvent(firstAttempt.output);
  log(
    "firstAttempt result: code=" + firstAttempt.code + " isError=" + Boolean(finalResultEvent?.isError) + " hasToolActivity=" + hasToolActivity()
  );
  if (!callbackState.resultEventSeen) {
    syncProviderStateToPersist("post-attempt");
  } else {
    log("skipping post-attempt sync because result-event sync already ran");
  }
  if (await setFinalizingState()) process.exit(0);
  const finalAttempt = {
    code: finalCode,
    terminatedBySignal: finalTerminatedBySignal,
    output: firstAttempt.output,
    timedOutForNoOutput: finalTimedOutForNoOutput,
    timedOutForMaxRuntime: finalTimedOutForMaxRuntime,
    timedOutForFirstEvent: finalTimedOutForFirstEvent,
    timedOutForFirstAssistant: finalTimedOutForFirstAssistant,
    timedOutAfterFirstText: finalTimedOutAfterFirstText,
    timedOutForZombie: finalTimedOutForZombie,
    toolStallErrorMessage: finalToolStallErrorMessage
  };
  const agentWasInterrupted = providerAttemptWasInterrupted(finalAttempt);
  const attemptEndedDueToTimeout = providerAttemptTimedOut(finalAttempt);
  const { success: runSucceededWithResult, error: resolvedError } = resolveProviderAttemptOutcome(finalAttempt, finalResultEvent);
  let errorValue = resolvedError;
  for (const step of callbackState.accumulatedSteps) step.status = "complete";
  const activityLog = serializeFinalSteps(
    callbackState.accumulatedSteps,
    finalResultEvent?.result ?? ""
  );
  let completionSuccess = agentWasInterrupted ? false : finalResultEvent ? !finalResultEvent.isError : finalCode === 0;
  if (attemptEndedDueToTimeout && !runSucceededWithResult) {
    completionSuccess = false;
  }
  log(
    "completion: success=" + completionSuccess + " code=" + finalCode + " hasResult=" + Boolean(finalResultEvent) + " error=" + (errorValue ? errorValue.slice(0, 200) : "none") + " steps=" + callbackState.accumulatedSteps.length
  );
  const completionArgs = buildTurnCompletionPayload({
    success: completionSuccess,
    result: finalResultEvent?.result ?? callbackState.rawOutput,
    error: errorValue,
    activityLog,
    resultEvent: finalResultEvent,
    entityFieldFallback: "entityId"
  });
  appendCurrentTurnLease(completionArgs);
  persistTurnWork();
  try {
    await deliverCompletionWithMedia(completionArgs);
    endTurnOwnership();
    syncProviderStateToPersist("completion");
    await stopStreamingLoops();
    await waitForPendingClaudeUsageReport();
    writeDoneFile(completionSuccess ? "success" : "error", {
      exitCode: finalCode,
      error: errorValue
    });
    process.exit(0);
  } catch (e) {
    console.error("Failed to send completion:", e);
    syncProviderStateToPersist("completion-error");
    await stopStreamingLoops();
    writeDoneFile("completion-error", {
      exitCode: finalCode,
      error: e instanceof Error ? e.message : String(e)
    });
    process.exit(1);
  }
} catch (err) {
  persistTurnWork();
  syncProviderStateToPersist("fatal-error");
  await stopStreamingLoops();
  writeDoneFile("fatal-error", {
    error: err instanceof Error ? err.message : String(err)
  });
  const errorArgs = {
    [ENTITY_ID_FIELD ?? "entityId"]: ENTITY_ID ?? "",
    success: false,
    result: null,
    error: appendDiagnosticTail(
      err instanceof Error ? err.message : "Failed to run " + (PROVIDER === "codex" ? "Codex SDK" : PROVIDER === "opencode" ? "Opencode CLI" : PROVIDER === "cursor" ? "Cursor CLI" : "Claude CLI")
    ),
    activityLog: serializeSteps(callbackState.accumulatedSteps)
  };
  if (RUN_ID) errorArgs.runId = RUN_ID;
  appendCurrentTurnLease(errorArgs);
  try {
    await sendTurnCompletion(COMPLETION_MUTATION ?? "", errorArgs);
  } catch {
  }
  process.exit(1);
}
`.trim();
