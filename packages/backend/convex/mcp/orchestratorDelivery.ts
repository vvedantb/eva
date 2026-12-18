import {
  normalizeAIModel,
  type AIModel,
  type ChatEntityKind,
} from "../validators";

export function resolveAgentModel(
  requestedModel: string | undefined,
  storedModel: string | undefined,
): AIModel {
  return normalizeAIModel(requestedModel ?? storedModel);
}

export type SandboxStartPlan = "run" | "start" | "wait";

export function decideSandboxStartPlan(
  status: string | undefined,
): SandboxStartPlan {
  if (status === "active") return "run";
  if (status === "starting" || status === "stopping") return "wait";
  return "start";
}

export const TASK_PREVIEW_SANDBOX_READY_TIMEOUT_MS = 240_000;
export const TASK_PREVIEW_SANDBOX_READY_POLL_MS = 2_000;

export interface AwaitSandboxActiveDeps {
  kind: ChatTargetKind;
  readStatus: () => Promise<string | undefined>;
  start: () => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
  pollMs?: number;
}

export async function awaitSandboxActive(
  deps: AwaitSandboxActiveDeps,
): Promise<{ startRequested: boolean }> {
  const now = deps.now ?? (() => Date.now());
  const timeoutMs = deps.timeoutMs ?? TASK_PREVIEW_SANDBOX_READY_TIMEOUT_MS;
  const pollMs = deps.pollMs ?? TASK_PREVIEW_SANDBOX_READY_POLL_MS;

  const plan = decideSandboxStartPlan(await deps.readStatus());
  if (plan === "run") return { startRequested: false };

  let started = false;
  const start = async () => {
    await deps.start();
    started = true;
  };

  if (plan === "start") {
    await start();
  }
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    const next = decideSandboxStartPlan(await deps.readStatus());
    if (next === "run") return { startRequested: started };
    if (next === "start") {
      if (started) {
        throw new Error(
          `The ${deps.kind} sandbox did not become ready. Start it from the sandbox panel and retry.`,
        );
      }
      await start();
    }
    await deps.sleep(pollMs);
  }
  throw new Error(
    `Timed out waiting for the ${deps.kind} sandbox to start. Start it from the sandbox panel and retry.`,
  );
}

export const SANDBOX_STOP_SETTLE_TIMEOUT_MS = 120_000;

export type ChatTargetKind = ChatEntityKind;
