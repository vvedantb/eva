import {
  AGENT_CWD,
  MAX_TOTAL_RUNTIME_MS,
  NO_OUTPUT_CHECK_INTERVAL_MS,
  NO_OUTPUT_TIMEOUT_MS,
  normalizedOpencodeModel,
} from "../config.js";
import { evaMcpServers } from "../evaMcp.js";
import { emitParsedStreamLine } from "../parse/streamRouter.js";
import {
  appendToRawLogFile,
  recordSdkAttemptFailure,
  recordSdkRetry,
  trimBufferHead,
} from "../runtime/buffers.js";
import { sleep } from "../runtime/daemonProcess.js";
import { holdRemoteTurn } from "../runtime/remoteTurn.js";
import { callbackState as S } from "../runtime/state.js";
import {
  syncOpencodeStateToPersist,
  writeOpencodeSessionState,
} from "../session/opencodeSession.js";
import type { ProviderAttemptResult, SessionMode } from "../types.js";
import { log, readTurnPrompt, withSystemPrompt } from "../utils.js";
import { beginSdkAttempt, finishSdkAttempt } from "./attemptResult.js";
import { resolvePinnedSdkEntry } from "./claudeSdk.js";
import {
  ensureOpencodeServer,
  readOpencodeServerLogTail,
} from "./opencodeServer.js";
import type {
  OpencodeAssistantMessage,
  OpencodeClientLike,
  OpencodeEvent,
  OpencodeNamedError,
  OpencodePart,
  OpencodeResult,
  OpencodeSdkModule,
} from "./opencodeSdkTypes.js";

const SDK_PACKAGE = "@opencode-ai/sdk";
const SDK_VERSION = "1.18.16";
const SDK_ENTRY_RELPATH = "/dist/client.js";

const IDLE_PROBE_AFTER_MS = 60_000;
const IDLE_PROBE_INTERVAL_MS = 15_000;
const IDLE_PROBE_STREAK = 2;
const LEFTOVER_POLL_MS = 100;
const LEFTOVER_TIMEOUT_MS = 10_000;

async function loadOpencodeSdk(): Promise<OpencodeSdkModule> {
  const mod: OpencodeSdkModule = await import(
    resolvePinnedSdkEntry({
      packageName: SDK_PACKAGE,
      version: SDK_VERSION,
      entryRelPath: SDK_ENTRY_RELPATH,
    })
  );
  return mod;
}

export function splitOpencodeModel(raw: string): {
  providerID: string;
  modelID: string;
} {
  const separator = raw.indexOf("/");
  if (separator <= 0 || separator === raw.length - 1) {
    return { providerID: "", modelID: raw };
  }
  return {
    providerID: raw.slice(0, separator),
    modelID: raw.slice(separator + 1),
  };
}

export type PartEmitState = {
  emittedTextLength: Map<string, number>;
  emittedToolStatus: Map<string, string>;
};

export function createPartEmitState(): PartEmitState {
  return { emittedTextLength: new Map(), emittedToolStatus: new Map() };
}

export function opencodePartToCliLine(
  part: OpencodePart,
  state: PartEmitState,
): string | null {
  if (part.type === "text" || part.type === "reasoning") {
    const emitted = state.emittedTextLength.get(part.id) ?? 0;
    if (part.text.length <= emitted) return null;
    const delta = part.text.slice(emitted);
    state.emittedTextLength.set(part.id, part.text.length);
    return JSON.stringify({
      type: part.type,
      part: { ...part, text: delta },
      sessionID: part.sessionID,
    });
  }
  if (part.type === "tool") {
    if (state.emittedToolStatus.get(part.id) === part.state.status) return null;
    state.emittedToolStatus.set(part.id, part.state.status);
    return JSON.stringify({
      type: "tool_use",
      part,
      sessionID: part.sessionID,
    });
  }
  if (part.type === "step-start" || part.type === "step-finish") {
    return JSON.stringify({
      type: part.type === "step-start" ? "step_start" : "step_finish",
      part,
      sessionID: part.sessionID,
    });
  }
  return null;
}

export function opencodeEventSessionId(event: OpencodeEvent): string {
  const properties = event.properties;
  if (!properties) return "";
  return (
    properties.part?.sessionID ??
    properties.info?.sessionID ??
    properties.sessionID ??
    ""
  );
}

export function opencodeErrorMessage(
  error: OpencodeNamedError | undefined,
): string {
  if (!error) return "";
  return error.data?.message || error.name || "Opencode error";
}

export type TurnUsage = {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  model: string;
};

const ZERO_USAGE: TurnUsage = {
  costUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  model: "",
};

export function readTurnUsage(info: OpencodeAssistantMessage): TurnUsage {
  return {
    costUsd: info.cost,
    inputTokens: info.tokens.input,
    outputTokens: info.tokens.output + info.tokens.reasoning,
    cacheReadTokens: info.tokens.cache.read,
    cacheWriteTokens: info.tokens.cache.write,
    model: info.modelID,
  };
}

function readMessageText(parts: OpencodePart[]): string {
  let text = "";
  for (const part of parts) {
    if (part.type === "text") text += part.text;
  }
  return text;
}

function resultFailure<TData>(result: OpencodeResult<TData>): string {
  return (
    opencodeErrorMessage(result.error) ||
    (result.response ? "HTTP " + String(result.response.status) : "no data")
  );
}

/**
 * Registers Eva's HTTP MCP server on the shared `opencode serve` process.
 *
 * opencode reads its `mcp` config once at server startup, and that server
 * outlives the callback (one per sandbox, reused by every turn), so a config
 * file would leave any already-running server without the tools. `POST /mcp`
 * registers the same descriptor on the live instance instead, and is skipped as
 * soon as the server reports the entry.
 *
 * Best-effort: a server Eva cannot register costs the turn its Eva tools, which
 * beats failing a turn that would otherwise run.
 */
export async function ensureEvaMcpServers(
  client: Pick<OpencodeClientLike, "mcp">,
  servers = evaMcpServers,
): Promise<void> {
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
      configured
        .filter(([name]) => !known[name])
        .map(async ([name, server]) => {
          const added = await client.mcp.add({
            body: {
              name,
              config:
                server.type === "stdio"
                  ? {
                      type: "local",
                      command: [server.command, ...server.args],
                      environment: server.env,
                      enabled: true,
                    }
                  : {
                      type: "remote",
                      url: server.url,
                      headers: server.headers,
                      enabled: true,
                    },
            },
          });
          log(
            added.data
              ? "opencode mcp server " +
                  name +
                  " registered (" +
                  (added.data[name]?.status ?? "unknown") +
                  ")"
              : "opencode mcp.add " + name + " failed: " + resultFailure(added),
          );
        }),
    );
  } catch (error) {
    log(
      "opencode mcp registration failed: " +
        (error instanceof Error ? error.message : String(error)),
    );
  }
}

function requireData<TData>(
  result: OpencodeResult<TData>,
  what: string,
): TData {
  if (result.data === undefined) {
    throw new Error("opencode " + what + " failed: " + resultFailure(result));
  }
  return result.data;
}

/**
 * Stops a turn that an earlier callback left running in this session. The
 * server outlives the callback, so a killed callback can leave its turn busy;
 * the next prompt would then wait for it and report its output and its end.
 * Returns false when the server did not settle in time, because a long turn can
 * lock up the server on abort.
 */
export async function stopLeftoverTurn(
  client: { session: Pick<OpencodeClientLike["session"], "status" | "abort"> },
  sessionId: string,
  timeoutMs = LEFTOVER_TIMEOUT_MS,
): Promise<boolean> {
  let expired = false;
  const isBusy = async (): Promise<boolean> => {
    const status = (await client.session.status()).data?.[sessionId];
    return status !== undefined && status.type !== "idle";
  };
  const settle = async (): Promise<boolean> => {
    if (!(await isBusy())) return true;
    log("opencode session is still busy with an earlier turn — aborting it");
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
    }),
  ]);
}

/**
 * Runs one OpenCode turn against the sandbox's `opencode serve` process.
 *
 * Shape mirrors runCursorSdkAttempt: SSE events are reshaped into the CLI's
 * JSONL lines and pushed through the realtime pipeline
 * (processRealtimeStdoutChunk -> opencodeParseLine -> canonical events), so
 * streaming, activity tracking and session persistence keep the existing
 * plumbing. The turn result is synthesized as a final `{type:"result"}` line
 * from the settled assistant message, which is why completion.ts no longer
 * reparses the whole stdout buffer for opencode.
 *
 * The prompt goes out via `promptAsync` rather than the blocking `prompt`
 * deliberately: a blocking prompt holds one HTTP response open for the whole
 * turn, and Node's undici default headersTimeout (300s) would abort any turn
 * running longer than five minutes.
 */
export async function runOpencodeSdkAttempt(
  sessionMode: SessionMode,
): Promise<ProviderAttemptResult> {
  beginSdkAttempt("runOpencodeSdkAttempt", sessionMode, () => ({
    label: "Starting Opencode agent...",
    detail:
      sessionMode.mode === "resume"
        ? "Restoring saved context..."
        : "Creating Opencode session...",
  }));

  let attemptOutput = "";
  let lastEventAt = Date.now();
  let watchdogClock = Date.now();
  let timedOutForNoOutput = false;
  let timedOutForMaxRuntime = false;
  let sawResult = false;
  let resultIsError = false;
  let attemptErrorMessage = "";

  const [sdk, baseUrl] = await Promise.all([
    loadOpencodeSdk(),
    ensureOpencodeServer(),
  ]);
  const client: OpencodeClientLike = sdk.createOpencodeClient({
    baseUrl,
    directory: AGENT_CWD,
  });

  const persistSessionId = (sessionId: string): void => {
    S.activeOpencodeSessionId = sessionId;
    writeOpencodeSessionState();
    syncOpencodeStateToPersist();
  };

  const createFreshSession = async (): Promise<string> => {
    const created = requireData(
      await client.session.create(),
      "session.create",
    );
    if (created.version !== SDK_VERSION) {
      log(
        "opencode server version " +
          created.version +
          " differs from the SDK pin " +
          SDK_VERSION,
      );
    }
    persistSessionId(created.id);
    return created.id;
  };

  let sessionId = "";
  if (sessionMode.mode === "resume" && sessionMode.sessionId) {
    const existing = await client.session.get({
      path: { id: sessionMode.sessionId },
    });
    if (existing.data) {
      sessionId = existing.data.id;
      persistSessionId(sessionId);
      if (!(await stopLeftoverTurn(client, sessionId))) {
        await ensureOpencodeServer();
        if (!(await stopLeftoverTurn(client, sessionId))) {
          throw new Error("The previous Opencode turn did not stop");
        }
      }
    } else {
      log(
        "runOpencodeSdkAttempt: session " +
          sessionMode.sessionId +
          " unknown to the server — starting a fresh session",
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
  let resolveTerminal = (): void => {};
  const terminal = new Promise<void>((resolve) => {
    resolveTerminal = resolve;
  });
  const markTerminal = (): void => {
    if (terminalReached) return;
    terminalReached = true;
    resolveTerminal();
  };

  const userMessageIds = new Set<string>();
  let assistantMessageId = "";
  let usage: TurnUsage = ZERO_USAGE;
  let turnErrorMessage = "";
  let sawSessionEvent = false;
  let idleProbeStreak = 0;
  let idleProbeInFlight = false;
  let lastIdleProbeAt = 0;

  const pushLine = (line: string): void => {
    emitParsedStreamLine(line);
    attemptOutput = trimBufferHead(attemptOutput + line);
  };

  const emitPart = (part: OpencodePart): void => {
    const line = opencodePartToCliLine(part, emitState);
    if (line) pushLine(line + "\n");
  };

  const abortSession = async (): Promise<void> => {
    await client.session.abort({ path: { id: sessionId } });
  };

  const abortTurn = (): void => {
    abortSession().catch(() => {
    });
    markTerminal();
  };

  const probeSessionIdle = async (): Promise<void> => {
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
          "runOpencodeSdkAttempt: server reports the session idle after an event gap — finishing turn",
        );
        appendToRawLogFile(
          "[sdk-recover] session idle detected by status poll\n",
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
    if (S.fatalHeartbeatErrorMessage) {
      attemptErrorMessage = S.fatalHeartbeatErrorMessage;
      abortTurn();
      return;
    }
    if (now - S.activeAttemptStartedAt > MAX_TOTAL_RUNTIME_MS) {
      timedOutForMaxRuntime = true;
      log("runOpencodeSdkAttempt: max runtime exceeded — aborting turn");
      abortTurn();
      return;
    }
    if (S.inFlightToolUses > 0) {
      watchdogClock = now;
    }
    if (
      now - lastEventAt > IDLE_PROBE_AFTER_MS &&
      now - lastIdleProbeAt > IDLE_PROBE_INTERVAL_MS
    ) {
      void probeSessionIdle();
    }
    if (now - watchdogClock > NO_OUTPUT_TIMEOUT_MS * 5) {
      timedOutForNoOutput = true;
      log("runOpencodeSdkAttempt: no SDK events — aborting turn");
      abortTurn();
    }
  }, NO_OUTPUT_CHECK_INTERVAL_MS);

  const consumeEvents = async (
    stream: AsyncIterable<OpencodeEvent>,
  ): Promise<void> => {
    for await (const event of stream) {
      if (terminalReached) break;
      if (opencodeEventSessionId(event) !== sessionId) continue;
      lastEventAt = Date.now();
      watchdogClock = lastEventAt;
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

  let releaseRemoteTurn = (): void => {};
  try {
    const events = await client.event.subscribe({ signal: streamAbort.signal });
    const consumed = consumeEvents(events.stream);
    consumed.catch(() => {
    });

    await mcpRegistered;
    releaseRemoteTurn = holdRemoteTurn(abortSession);
    const accepted = await client.session.promptAsync({
      path: { id: sessionId },
      body: {
        ...(model.providerID ? { model } : {}),
        parts: [{ type: "text", text: combinedPrompt }],
      },
    });
    if (accepted.error || accepted.response?.ok === false) {
      throw new Error(
        "opencode session.promptAsync failed: " + resultFailure(accepted),
      );
    }
    lastEventAt = Date.now();
    watchdogClock = lastEventAt;

    await Promise.race([terminal, consumed]);
    markTerminal();

    const finalMessage = assistantMessageId
      ? await client.session.message({
          path: { id: sessionId, messageID: assistantMessageId },
        })
      : null;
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
        duration_ms: Date.now() - S.activeAttemptStartedAt,
        total_cost_usd: usage.costUsd,
        model: usage.model || normalizedOpencodeModel,
        usage: {
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          cache_read_input_tokens: usage.cacheReadTokens,
          cache_creation_input_tokens: usage.cacheWriteTokens,
        },
      }) + "\n",
    );
    sawResult = true;
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    attemptErrorMessage = messageText;
    log("runOpencodeSdkAttempt: turn failed — " + messageText);
    recordSdkAttemptFailure(messageText, {
      extraStderr: readOpencodeServerLogTail(1_000),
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
    errorMessage: attemptErrorMessage,
  });
}
