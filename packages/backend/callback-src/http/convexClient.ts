import {
  CALLBACK_HTTP_MAX_RETRIES,
  CALLBACK_HTTP_RETRY_BASE_MS,
  CALLBACK_HTTP_TIMEOUT_MS,
  CONVEX_SITE_URL,
  CONVEX_TOKEN,
  CONVEX_URL,
  HARNESS_CATALOG_SANDBOX_ID,
  HARNESS_CATALOG_TOKEN,
  REPO_ID,
  STREAMING_HMAC,
  STREAMING_ENTITY_ID,
  STREAMING_HEARTBEAT_MAX_RETRIES,
} from "../config.js";
import type { ConvexCallType, JsonObject, JsonValue } from "../types.js";
import { isJsonObject, log, readResponseJson } from "../utils.js";
import {
  getCurrentTurnLease,
  noteHeartbeatResponse,
  type TurnLeaseIdentity,
} from "../runtime/turnLease.js";
import { callbackState } from "../runtime/state.js";
import { appendVmMemory } from "../runtime/vmMemory.js";

function appendTurnLease(
  body: URLSearchParams,
  identity: TurnLeaseIdentity | null,
): void {
  if (identity === null) return;
  body.set("turnId", identity.turnId);
  body.set("leaseGeneration", String(identity.leaseGeneration));
  if (!body.has("timing") && callbackState.pendingTiming) {
    body.set("timing", callbackState.pendingTiming.name);
    body.set("elapsed", String(callbackState.pendingTiming.value));
    callbackState.pendingTiming = null;
  }
}

/** Wraps fetch with an AbortController timeout. */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number = CALLBACK_HTTP_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildRetryDelayMs(attempt: number): number {
  const exponential = Math.pow(2, attempt - 1) * CALLBACK_HTTP_RETRY_BASE_MS;
  const jitter = Math.floor(Math.random() * 500);
  return exponential + jitter;
}

async function withRetries<T>(
  label: string,
  maxRetries: number,
  run: () => Promise<T>,
  shouldRetry: (error: Error) => boolean = () => true,
): Promise<T> {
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
        label +
          " attempt " +
          attempt +
          " failed, retrying in " +
          delayMs +
          "ms: " +
          String(e),
      );
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

export class HttpResponseError extends Error {
  readonly status: number;

  constructor(label: string, status: number, body: string) {
    super(label + " failed: " + status + " " + body);
    this.name = "HttpResponseError";
    this.status = status;
  }
}

/** Network failures and server errors may recover; deterministic 4xx do not. */
export function shouldRetryHttpError(error: Error): boolean {
  return !(error instanceof HttpResponseError) || error.status >= 500;
}

async function postSignedForm(
  url: string,
  body: URLSearchParams,
  label: string,
): Promise<string> {
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new HttpResponseError(label, res.status, text);
  }
  return res.text();
}

const renewal = process.env.EVA_VM_RENEWAL;
delete process.env.EVA_VM_RENEWAL;
let accessToken = CONVEX_TOKEN;
let refreshAt = Date.now() + 12 * 60_000;
let refreshing: Promise<string> | undefined;

async function renewVmToken(ticket: string): Promise<string> {
  const response = await fetchWithTimeout(CONVEX_URL + "/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: "sandboxJwt:renewVm",
      args: { renewal: ticket },
      format: "json",
    }),
  });
  const data = await readResponseJson(response);
  if (!response.ok || !isJsonObject(data) || typeof data.value !== "string") {
    throw new Error("Sandbox session renewal failed");
  }
  accessToken = data.value;
  refreshAt = Date.now() + 12 * 60_000;
  return accessToken;
}

export async function currentVmToken(): Promise<string | undefined> {
  if (!renewal || Date.now() < refreshAt) return accessToken;
  refreshing ??= renewVmToken(renewal).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

async function callConvex(
  type: ConvexCallType,
  path: string,
  args: JsonObject,
): Promise<JsonValue> {
  const endpoint = type === "mutation" ? "/api/mutation" : "/api/action";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = await currentVmToken();
  if (token) headers["Authorization"] = "Bearer " + token;
  const res = await fetchWithTimeout(CONVEX_URL + endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ path, args, format: "json" }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      "Convex " + type + " " + path + " failed: " + res.status + " " + text,
    );
  }
  return (await readResponseJson(res)) ?? null;
}

/** Calls Convex with automatic retry on failure. */
export async function callConvexWithRetry(
  type: ConvexCallType,
  path: string,
  args: JsonObject,
  maxRetries: number = CALLBACK_HTTP_MAX_RETRIES,
): Promise<JsonValue> {
  return await withRetries("callConvex(" + type + ")", maxRetries, () =>
    callConvex(type, path, args),
  );
}

/** One built-in slash command as the harness CLI describes it. */
export interface HarnessCommandReport {
  name: string;
  description: string;
  argumentHint?: string;
}

/**
 * Reports the harness CLI's built-in slash-command catalog. Returns null when
 * the launcher injected no signature (older backend, or no ENCRYPTION_KEY) —
 * the catalog is a nicety, so an unsigned daemon simply does not report.
 */
export async function callHarnessSkillCatalogReport(
  provider: string,
  cliVersion: string,
  skills: readonly HarnessCommandReport[],
): Promise<string | null> {
  if (
    !CONVEX_SITE_URL ||
    !HARNESS_CATALOG_TOKEN ||
    !HARNESS_CATALOG_SANDBOX_ID ||
    !REPO_ID
  ) {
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
    shouldRetryHttpError,
  );
}

export async function reportFirstText(name: "agentFirstDelta" | "agentFirstBlock", value: number) {
  const identity = getCurrentTurnLease();
  if (!identity || !CONVEX_SITE_URL || !STREAMING_HMAC || !STREAMING_ENTITY_ID) return;
  const body = new URLSearchParams({
    entityId: STREAMING_ENTITY_ID,
    hmac: STREAMING_HMAC,
    touchOnly: "1",
    timing: name,
    elapsed: String(value),
  });
  appendTurnLease(body, identity);
  await postSignedForm(CONVEX_SITE_URL + "/api/streaming/heartbeat", body, "First text timing");
}

async function callStreamingHeartbeatTouchOnce(
  entityId: string,
): Promise<string | JsonValue> {
  const identity = getCurrentTurnLease();
  if (identity === null) return null;
  if (CONVEX_SITE_URL && STREAMING_HMAC) {
    const body = new URLSearchParams();
    body.set("entityId", entityId);
    body.set("hmac", STREAMING_HMAC);
    body.set("touchOnly", "1");
    appendTurnLease(body, identity);
    appendVmMemory(body);
    const response = await postSignedForm(
      CONVEX_SITE_URL + "/api/streaming/heartbeat",
      body,
      "Streaming heartbeat touch",
    );
    noteHeartbeatResponse(response, identity);
    return response;
  }

  const response = await callConvex("mutation", "turns:heartbeatFromCallback", {
    entityId,
    touchOnly: true,
    turnId: identity.turnId,
    leaseGeneration: identity.leaseGeneration,
  });
  noteHeartbeatResponse(response, identity);
  return response;
}

async function callStreamingHeartbeatOnce(
  entityId: string,
  currentActivity: string,
  currentContent: string,
  pendingQuestion?: string,
): Promise<string | JsonValue> {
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
    const response = await postSignedForm(
      CONVEX_SITE_URL + "/api/streaming/heartbeat",
      body,
      "Streaming heartbeat",
    );
    noteHeartbeatResponse(response, identity);
    return response;
  }

  const args: JsonObject = {
    entityId,
    touchOnly: false,
    currentActivity,
    currentContent,
    turnId: identity.turnId,
    leaseGeneration: identity.leaseGeneration,
  };
  if (pendingQuestion) {
    args.pendingQuestion = pendingQuestion;
  }
  const response = await callConvex(
    "mutation",
    "turns:heartbeatFromCallback",
    args,
  );
  noteHeartbeatResponse(response, identity);
  return response;
}

/** Sends a streaming heartbeat update with current activity and content. */
export async function callStreamingHeartbeat(
  entityId: string,
  currentActivity: string,
  currentContent: string,
  pendingQuestion?: string,
): Promise<string | JsonValue> {
  return await withRetries(
    "streaming heartbeat",
    STREAMING_HEARTBEAT_MAX_RETRIES,
    () =>
      callStreamingHeartbeatOnce(
        entityId,
        currentActivity,
        currentContent,
        pendingQuestion,
      ),
  );
}

/**
 * Convex `/api/mutation` wraps returns in `{ status, value }`. Readers accept
 * either that envelope or a bare object so older/unwrapped fixtures still work.
 */
export function unwrapConvexMutationPayload(
  result: JsonValue,
): JsonObject | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    return null;
  }
  const inner = result.value;
  return typeof inner === "object" && inner !== null && !Array.isArray(inner)
    ? inner
    : result;
}

/** Retries a lightweight touch heartbeat (no activity payload). */
export async function callStreamingHeartbeatTouch(
  entityId: string,
): Promise<string | JsonValue> {
  return await withRetries(
    "streaming heartbeat touch",
    STREAMING_HEARTBEAT_MAX_RETRIES,
    () => callStreamingHeartbeatTouchOnce(entityId),
  );
}
