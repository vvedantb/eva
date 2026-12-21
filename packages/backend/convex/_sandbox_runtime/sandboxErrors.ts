import { z } from "zod";
import { SandboxProviderError } from "../_sandbox/provider";

export type SandboxErrorKind =
  | "sandbox-gone"
  | "auth"
  | "transient"
  | "unknown";

export type SandboxErrorClassification = {
  kind: SandboxErrorKind;
  signal:
    | "in-vm-command"
    | "http-status"
    | "provider-code"
    | "eva-verdict"
    | "provider-message"
    | "unclassified";
  httpStatus?: number;
};

export class SandboxCommandFailedError extends Error {
  readonly exitCode: number;
  readonly output: string;

  constructor(
    message: string,
    details: { exitCode: number; output: string },
  ) {
    super(message);
    this.name = "SandboxCommandFailedError";
    this.exitCode = details.exitCode;
    this.output = details.output;
  }
}

export class SandboxGoneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxGoneError";
  }
}

export class SandboxExecTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxExecTimeoutError";
  }
}

export function isSandboxUnresponsiveError(error: unknown): boolean {
  if (error instanceof SandboxCommandFailedError) {
    return error.exitCode === 137;
  }
  return error instanceof SandboxExecTimeoutError;
}

const apiErrorShape = z.object({
  response: z.object({ status: z.number().int() }),
});

const authNotOkShape = z.object({
  name: z.literal("NotOk"),
  response: z.object({ statusCode: z.number().int() }),
});

const streamErrorShape = z.object({
  name: z.literal("StreamError"),
  code: z.string(),
});

function extractSandboxHttpStatus(error: unknown): number | undefined {
  if (error instanceof SandboxProviderError) return error.httpStatus;
  const notOk = authNotOkShape.safeParse(error);
  if (notOk.success) return notOk.data.response.statusCode;
  const api = apiErrorShape.safeParse(error);
  if (api.success) return api.data.response.status;
  return undefined;
}

const LIVE_STREAM_ERROR_CODES = new Set([
  "stream_ended_early",
  "stream_closed",
]);

function kindFromHttpStatus(status: number): SandboxErrorKind {
  if (status === 404 || status === 410) return "sandbox-gone";
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 429 || status >= 500) return "transient";
  return "unknown";
}

/**
 * LAST RESORT. Only ever applied to a provider error's own detail (the API
 * response body / the SDK's message), never to command output or to a message
 * eva assembled around in-VM text.
 *
 * Kept because the provider reports a missing *snapshot* only in the response
 * body, with no distinct HTTP status: a resume against an evicted snapshot
 * comes back 400 with `snapshot_not_found` in the JSON.
 */
export function classifyProviderDetail(detail: string): SandboxErrorKind {
  const msg = detail.toLowerCase();

  if (
    msg.includes("snapshot_not_found") ||
    msg.includes("invalid_snapshot") ||
    msg.includes("snapshot not found") ||
    (msg.includes("snapshot") &&
      (msg.includes("does not exist") || msg.includes("expired")))
  ) {
    return "sandbox-gone";
  }

  if (
    /\bsandbox\b.{0,80}\b(not found|does not exist|deleted|destroyed|archived|gone)\b/.test(
      msg,
    ) ||
    /\b(not found|does not exist|deleted|destroyed|archived|gone)\b.{0,80}\bsandbox\b/.test(
      msg,
    )
  ) {
    return "sandbox-gone";
  }

  return "unknown";
}

export function classifySandboxError(
  error: unknown,
): SandboxErrorClassification {
  if (error instanceof SandboxCommandFailedError) {
    return { kind: "unknown", signal: "in-vm-command" };
  }

  const httpStatus = extractSandboxHttpStatus(error);
  if (httpStatus !== undefined) {
    const kind = kindFromHttpStatus(httpStatus);
    if (kind !== "unknown") return { kind, signal: "http-status", httpStatus };
  }

  const stream = streamErrorShape.safeParse(error);
  if (stream.success && LIVE_STREAM_ERROR_CODES.has(stream.data.code)) {
    return { kind: "transient", signal: "provider-code", httpStatus };
  }

  if (error instanceof SandboxGoneError) {
    return { kind: "sandbox-gone", signal: "eva-verdict", httpStatus };
  }

  if (error instanceof SandboxProviderError) {
    const kind = classifyProviderDetail(error.detail);
    if (kind !== "unknown") {
      return { kind, signal: "provider-message", httpStatus };
    }
  }

  return { kind: "unknown", signal: "unclassified", httpStatus };
}

export function isSandboxGoneError(error: unknown): boolean {
  return classifySandboxError(error).kind === "sandbox-gone";
}
