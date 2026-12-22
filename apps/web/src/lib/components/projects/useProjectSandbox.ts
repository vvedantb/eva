import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { useSandboxControls } from "@/lib/components/sandbox/useSandboxLifecycle";
import { useOwnedSession } from "@/lib/components/sandbox/useOwnedSession";

export function useProjectSandbox(projectId: Id<"projects">) {
  const projectSession = useOwnedSession({ kind: "project", projectId });
  const { sandbox } = projectSession;
  const startSessionSandbox = useMutation(api.sessions.startSandbox);
  const stopWorkSandbox = useMutation(api.sessions.stopWorkSandbox);

  const controls = useSandboxControls({
    status: sandbox.status,
    owner: sandbox.owner,
    start: async () => {
      const { sessionId } = await projectSession.ensure();
      return await startSessionSandbox({ sessionId });
    },
    stop: () => stopWorkSandbox({ target: { projectId } }),
  });

  return {
    projectSession,
    sandbox,
    sandboxId: sandbox.sandboxId,
    ...controls,
  };
}
