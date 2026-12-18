import { useEffect, useRef, useState } from "react";
import { api, type Doc, type SandboxOwner } from "@eva/backend";
import { sandboxStartupEntityId } from "@eva/shared";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { catchMutationError } from "@/lib/utils/mutationToast";

type SandboxStatus = Doc<"sessions">["status"];

type SandboxAction = "start" | "stop";

export function useSandboxControls({
  status,
  owner,
  active = true,
  start,
  stop,
  onStarted,
}: {
  status: SandboxStatus | undefined;
  owner: SandboxOwner | undefined;
  active?: boolean;
  start: () => Promise<unknown>;
  stop: () => Promise<unknown>;
  onStarted?: () => void;
}) {
  const [pending, setPending] = useState<SandboxAction | null>(null);
  const startupStreaming = useQuery(
    api.streaming.get,
    active && status === "starting" && owner
      ? { entityId: sandboxStartupEntityId(owner) }
      : "skip",
  );

  const run = async (action: SandboxAction, request: () => Promise<void>) => {
    setPending(action);
    await request()
      .catch(() => undefined)
      .finally(() => setPending(null));
  };

  const handleStartSandbox = () =>
    run("start", async () => {
      await catchMutationError(start(), "Couldn't start sandbox", "sandbox-start");
      onStarted?.();
    });
  const handleStopSandbox = () =>
    run("stop", async () => {
      await catchMutationError(stop(), "Couldn't stop sandbox", "sandbox-stop");
    });

  return {
    isSandboxActive: status === "active",
    isSandboxStarting: pending === "start" || status === "starting",
    isSandboxStopping: pending === "stop" || status === "stopping",
    sandboxStartupActivity: startupStreaming?.currentActivity,
    handleStartSandbox,
    handleStopSandbox,
    handleSandboxToggle: (action: SandboxAction) =>
      action === "start" ? handleStartSandbox() : handleStopSandbox(),
  };
}

export function useAgentBrowsingAutoSwitch(
  agentBrowsingAt: number | undefined,
  onAgentTookBrowser: () => void,
  enabled = true,
) {
  const prevAgentBrowsingAt = useRef<number | undefined>(undefined);
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    const prev = prevAgentBrowsingAt.current;
    prevAgentBrowsingAt.current = agentBrowsingAt;
    if (!enabled) return;
    if (agentBrowsingAt === undefined || prev !== undefined) return;
    onAgentTookBrowser();
  }, [agentBrowsingAt, enabled, onAgentTookBrowser]);
  /* eslint-enable no-effect/no-event-handler */
}
