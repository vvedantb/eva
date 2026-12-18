import type { ConvexHttpClient } from "convex/browser";
import { api } from "@eva/backend";
import { sandboxStartupEntityId } from "@eva/shared";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";
import { parsePreviewLink } from "./sharedPreview";

export type WakeStep = { label: string; status: "active" | "complete" | "pending" };

export type WakeProgress =
  | { phase: "opening" }
  | { phase: "starting"; steps: WakeStep[] }
  | { phase: "devServer" };

const firstPollDelay = 1500;
const pollInterval = 1000;

async function readProgress(
  convex: ConvexHttpClient,
  location: Pick<Location, "pathname" | "search">,
): Promise<WakeProgress> {
  const { kind, id } = parsePreviewLink(location);
  const target = await convex.query(api.sandboxWake.getWakeTarget, { kind, id });
  if (target?.status === "active") return { phase: "devServer" };
  if (target?.status !== "starting" || !target.sessionId) return { phase: "opening" };
  const activity = await convex.query(api.streaming.get, {
    entityId: sandboxStartupEntityId({ kind: "session", sessionId: target.sessionId }),
  });
  const steps = (parseActivitySteps(activity?.currentActivity) ?? []).map(
    (step): WakeStep => ({
      label: step.label,
      status: step.status === "complete" || step.status === "pending" ? step.status : "active",
    }),
  );
  return { phase: "starting", steps };
}

/**
 * Polls the shared link's sandbox while the handoff waits, so a cold start
 * shows its startup steps. Waits first: a warm sandbox opens before any poll.
 * Returns a stop function.
 */
export function watchWakeProgress(
  convex: ConvexHttpClient,
  location: Pick<Location, "pathname" | "search">,
  onProgress: (progress: WakeProgress) => void,
): () => void {
  let stopped = false;
  let timer = setTimeout(async function tick() {
    const progress = await readProgress(convex, location).catch(() => null);
    if (stopped) return;
    if (progress) onProgress(progress);
    timer = setTimeout(tick, pollInterval);
  }, firstPollDelay);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
