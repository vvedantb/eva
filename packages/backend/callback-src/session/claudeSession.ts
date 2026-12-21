import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import {
  CLAUDE_LOCAL_PROJECT_DIR,
  CLAUDE_LOCAL_STATE_FILE,
  CLAUDE_PERSIST_DIR,
  CLAUDE_PERSIST_PROJECT_DIR,
  CLAUDE_PERSIST_STATE_FILE,
  CLAUDE_RUNTIME_CONFIG_DIR,
  SYSTEM_PROMPT,
  WORK_DIR,
} from "../config.js";
import { pushNoticeStep, updateThinkingStep } from "../parse/canonical.js";
import { callbackState as S } from "../runtime/state.js";
import type { SessionMode, StartupStep } from "../types.js";
import {
  buildClaudeTranscriptPath,
  isSafeClaudeSessionId,
  copyBaseClaudeConfig,
  copyFileIfPresent,
  log,
  logTranscriptStats,
  runTimedBashSync,
  tryParseJsonObject,
} from "../utils.js";

export function buildClaudeStartupStep(): StartupStep {
  if (S.waitingForFirstAssistantEvent && S.claudeInitAt > 0) {
    const elapsedSeconds = Math.max(
      1,
      Math.floor((Date.now() - S.claudeInitAt) / 1000),
    );
    return S.activeClaudeSessionMode === "resume"
      ? {
          label: "Restoring Claude session...",
          detail:
            "Claude started. Restoring saved context... " +
            elapsedSeconds +
            "s",
        }
      : {
          label: "Starting Claude CLI...",
          detail:
            "Claude started. Waiting for first output... " +
            elapsedSeconds +
            "s",
        };
  }
  return S.activeClaudeSessionMode === "resume"
    ? {
        label: "Starting Claude CLI...",
        detail: "Launching Claude with saved session...",
      }
    : {
        label: "Starting Claude CLI...",
        detail: "Launching Claude process...",
      };
}

const CONTEXT_LOST_NOTICE =
  "Note from Eva: the saved conversation for this chat could not be restored, so this turn starts without it. Earlier messages and instructions are not available to you. Check git status and git log for the work so far, and ask the user if you need context.";

let contextLostReason: string | null = null;

export function markClaudeContextLost(reason: string): void {
  contextLostReason = reason;
  log("claude context lost: " + reason);
}

export function withContextLossNotice(prompt: string): string {
  if (contextLostReason === null) return prompt;
  pushNoticeStep("Earlier context lost", contextLostReason);
  contextLostReason = null;
  return CONTEXT_LOST_NOTICE + "\n\n" + prompt;
}

const EVA_SDK_SYSTEM_APPEND =
  "You are running inside Eva, a platform that runs coding agents in remote sandboxes against GitHub repos. Treat the workspace as the active repo checkout.";

const LAUNCH_SYSTEM_TEXT = SYSTEM_PROMPT
  ? `${EVA_SDK_SYSTEM_APPEND}\n\n${SYSTEM_PROMPT}`
  : EVA_SDK_SYSTEM_APPEND;

/**
 * `used` is the system text the conversation started with. It must not change
 * on resume: the API ties the saved thinking blocks to it and can answer 400.
 * `latest` is the newest text the model has been given, in the system prompt
 * or in a later turn.
 */
type HeldSystemPrompt = { used: string; latest: string };

const launchSystemPrompt = (): HeldSystemPrompt => ({
  used: LAUNCH_SYSTEM_TEXT,
  latest: LAUNCH_SYSTEM_TEXT,
});

let heldSystemPrompt = launchSystemPrompt();

/** The system text for a query: a resumed chat keeps the one it started with. */
export function claudeSystemPrompt(mode: SessionMode["mode"]): string {
  if (mode !== "resume") heldSystemPrompt = launchSystemPrompt();
  return heldSystemPrompt.used;
}

function instructionUpdate(): string {
  return `Note from Eva: the instructions for this chat changed. These replace the earlier Eva instructions:\n\n${LAUNCH_SYSTEM_TEXT}`;
}

/** Puts changed instructions in front of the next turn, once per change. */
export function withInstructionUpdate(prompt: string): string {
  if (heldSystemPrompt.latest === LAUNCH_SYSTEM_TEXT) return prompt;
  heldSystemPrompt = { ...heldSystemPrompt, latest: LAUNCH_SYSTEM_TEXT };
  return `${instructionUpdate()}\n\n${prompt}`;
}

/** Compaction can drop an update sent in an earlier turn, so it is sent again. */
export function instructionUpdateAfterCompaction(): string | null {
  return heldSystemPrompt.used === LAUNCH_SYSTEM_TEXT
    ? null
    : instructionUpdate();
}

function readClaudeSessionState(): {
  resumeSessionId: string;
  systemPrompt: HeldSystemPrompt | null;
} | null {
  if (!existsSync(CLAUDE_LOCAL_STATE_FILE)) {
    return null;
  }
  const parsed = tryParseJsonObject(
    readFileSync(CLAUDE_LOCAL_STATE_FILE, "utf8"),
  );
  if (!parsed) return null;
  const resumeSessionId =
    typeof parsed.resumeSessionId === "string"
      ? parsed.resumeSessionId.trim()
      : "";
  if (!isSafeClaudeSessionId(resumeSessionId)) {
    return null;
  }
  const { systemPrompt: used, latestSystemPrompt: latest } = parsed;
  return {
    resumeSessionId,
    systemPrompt:
      typeof used === "string" && typeof latest === "string"
        ? { used, latest }
        : null,
  };
}

function writeClaudeSessionState(): void {
  if (!process.env.CLAUDE_SESSION_ID) {
    return;
  }
  const resumeSessionId =
    typeof S.activeClaudeSessionId === "string" &&
    S.activeClaudeSessionId.trim()
      ? S.activeClaudeSessionId.trim()
      : process.env.CLAUDE_SESSION_ID;
  if (!resumeSessionId) {
    return;
  }
  mkdirSync(CLAUDE_RUNTIME_CONFIG_DIR, { recursive: true });
  writeFileSync(
    CLAUDE_LOCAL_STATE_FILE,
    JSON.stringify(
      {
        logicalSessionId: process.env.CLAUDE_SESSION_ID,
        resumeSessionId,
        systemPrompt: heldSystemPrompt.used,
        latestSystemPrompt: heldSystemPrompt.latest,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
}

function collectClaudeTranscriptSessionIds(): string[] {
  const sessionIds = new Set<string>();
  const configuredSessionId = process.env.CLAUDE_SESSION_ID;
  if (configuredSessionId) {
    sessionIds.add(configuredSessionId);
  }
  const persistedState = readClaudeSessionState();
  if (persistedState && persistedState.resumeSessionId) {
    sessionIds.add(persistedState.resumeSessionId);
  }
  const currentSessionId =
    typeof S.activeClaudeSessionId === "string"
      ? S.activeClaudeSessionId.trim()
      : "";
  if (currentSessionId) {
    sessionIds.add(currentSessionId);
  }
  return Array.from(sessionIds).filter(isSafeClaudeSessionId);
}

function hydratePersistedClaudeState(): void {
  const startedAt = Date.now();
  if (!process.env.CLAUDE_SESSION_ID) {
    log("hydratePersistedClaudeState skipped: no Claude session id");
    return;
  }
  copyBaseClaudeConfig();
  mkdirSync(CLAUDE_LOCAL_PROJECT_DIR, { recursive: true });
  const prepareScript =
    "mkdir -p " +
    JSON.stringify(CLAUDE_LOCAL_PROJECT_DIR) +
    " " +
    JSON.stringify(CLAUDE_RUNTIME_CONFIG_DIR);
  runTimedBashSync(prepareScript, "hydratePersistedClaudeState(prepare)");
  copyFileIfPresent(
    CLAUDE_PERSIST_STATE_FILE,
    CLAUDE_LOCAL_STATE_FILE,
    "hydratePersistedClaudeState(state)",
  );
  const transcriptSessionIds = collectClaudeTranscriptSessionIds();
  for (const sessionId of transcriptSessionIds) {
    copyFileIfPresent(
      buildClaudeTranscriptPath(CLAUDE_PERSIST_PROJECT_DIR, sessionId),
      buildClaudeTranscriptPath(CLAUDE_LOCAL_PROJECT_DIR, sessionId),
      "hydratePersistedClaudeState(" + sessionId + ")",
    );
  }
  log(
    "hydratePersistedClaudeState sessionIds=" +
      (transcriptSessionIds.length > 0
        ? transcriptSessionIds.join(",")
        : "none"),
  );
  log(
    "hydratePersistedClaudeState finished in " +
      String(Date.now() - startedAt) +
      "ms",
  );
}

function ensureClaudeWorkspaceTrust(): void {
  const configPath = CLAUDE_RUNTIME_CONFIG_DIR + "/.claude.json";
  mkdirSync(CLAUDE_RUNTIME_CONFIG_DIR, { recursive: true });
  const parsed = existsSync(configPath)
    ? tryParseJsonObject(readFileSync(configPath, "utf8"))
    : null;
  const config = parsed ? { ...parsed } : {};
  const rawProjects = config.projects;
  const projects =
    rawProjects &&
    typeof rawProjects === "object" &&
    !Array.isArray(rawProjects)
      ? { ...rawProjects }
      : {};
  const rawProject = projects[WORK_DIR];
  const projectEntry =
    rawProject && typeof rawProject === "object" && !Array.isArray(rawProject)
      ? { ...rawProject }
      : {};
  projectEntry.hasTrustDialogAccepted = true;
  projects[WORK_DIR] = projectEntry;
  config.projects = projects;
  writeFileSync(configPath, JSON.stringify(config, null, 2));
}

function resolveClaudeSessionMode(): SessionMode {
  const configuredSessionId = process.env.CLAUDE_SESSION_ID;
  if (!configuredSessionId) {
    return { mode: "none", sessionId: null };
  }
  const persistedState = readClaudeSessionState();
  if (persistedState) {
    if (
      existsSync(
        buildClaudeTranscriptPath(
          CLAUDE_LOCAL_PROJECT_DIR,
          persistedState.resumeSessionId,
        ),
      )
    ) {
      return { mode: "resume", sessionId: persistedState.resumeSessionId };
    }
    markClaudeContextLost(
      "The saved Claude transcript was missing, so a fresh session started.",
    );
    return { mode: "session", sessionId: configuredSessionId };
  }
  if (
    existsSync(
      buildClaudeTranscriptPath(CLAUDE_LOCAL_PROJECT_DIR, configuredSessionId),
    )
  ) {
    return { mode: "resume", sessionId: configuredSessionId };
  }
  return { mode: "session", sessionId: configuredSessionId };
}

export function syncClaudeStateToPersist(reason: string): void {
  if (!process.env.CLAUDE_SESSION_ID) {
    return;
  }
  writeClaudeSessionState();
  const prepareScript =
    "mkdir -p " +
    JSON.stringify(CLAUDE_PERSIST_PROJECT_DIR) +
    " " +
    JSON.stringify(CLAUDE_PERSIST_DIR);
  runTimedBashSync(
    prepareScript,
    "syncClaudeStateToPersist(" + reason + ":prepare)",
  );
  copyFileIfPresent(
    CLAUDE_LOCAL_STATE_FILE,
    CLAUDE_PERSIST_STATE_FILE,
    "syncClaudeStateToPersist(" + reason + ":state)",
  );
  const transcriptSessionIds = collectClaudeTranscriptSessionIds();
  for (const sessionId of transcriptSessionIds) {
    copyFileIfPresent(
      buildClaudeTranscriptPath(CLAUDE_LOCAL_PROJECT_DIR, sessionId),
      buildClaudeTranscriptPath(CLAUDE_PERSIST_PROJECT_DIR, sessionId),
      "syncClaudeStateToPersist(" + reason + ":" + sessionId + ")",
    );
  }
  log(
    "syncClaudeStateToPersist(" +
      reason +
      ") sessionIds=" +
      (transcriptSessionIds.length > 0
        ? transcriptSessionIds.join(",")
        : "none"),
  );
}

export function prepareClaudeSessionState(): SessionMode {
  if (!process.env.CLAUDE_SESSION_ID) {
    S.activeClaudeSessionMode = "none";
    updateThinkingStep("Starting Claude CLI...", "Launching Claude process...");
    return { mode: "none", sessionId: null };
  }
  updateThinkingStep(
    "Preparing Claude session...",
    "Hydrating saved session...",
  );
  hydratePersistedClaudeState();
  ensureClaudeWorkspaceTrust();
  const sessionMode = resolveClaudeSessionMode();
  heldSystemPrompt =
    (sessionMode.mode === "resume"
      ? readClaudeSessionState()?.systemPrompt
      : null) ?? launchSystemPrompt();
  S.activeClaudeSessionMode = sessionMode.mode;
  updateThinkingStep(
    "Preparing Claude session...",
    sessionMode.mode === "resume"
      ? "Saved session hydrated. Starting Claude..."
      : "Preparing fresh saved session...",
  );
  if (sessionMode.sessionId) {
    S.activeClaudeSessionId = sessionMode.sessionId;
  }
  logTranscriptStats(
    sessionMode.sessionId ?? "",
    sessionMode.mode === "resume"
      ? "resume transcript stats"
      : "session transcript stats",
  );
  log(
    "prepareClaudeSessionState resolved mode=" +
      sessionMode.mode +
      " sessionId=" +
      (sessionMode.sessionId || "none"),
  );
  return sessionMode;
}
