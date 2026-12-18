import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  SandboxChatPanel,
  type SandboxChatPanelProps,
} from "@/lib/components/chat/SandboxChatPanel";
import type { SandboxChatBinding } from "@/lib/components/chat/sandboxChatBinding";
import { useOwnedChatBinding } from "@/lib/components/chat/useOwnedChatBinding";
import type { OwnedSession } from "@/lib/components/sandbox/useOwnedSession";
import { useProjectOwnerProviderAccounts } from "@/lib/hooks/useAvailableAiModels";

export function ProjectSandboxChatPanel({
  projectId,
  projectSession,
  ...panel
}: SandboxChatPanelProps & {
  projectId: Id<"projects">;
  projectSession: OwnedSession;
}) {
  const binding = useProjectChatBinding(projectId, projectSession);
  return (
    <SandboxChatPanel binding={binding} {...panel} bubbleChat="coordinator" />
  );
}

export function useProjectChatBinding(
  projectId: Id<"projects">,
  projectSession: OwnedSession,
): SandboxChatBinding {
  const project = useQuery(api.projects.get, { id: projectId });
  const { options: accounts, resolveId: resolveAccountId } =
    useProjectOwnerProviderAccounts(projectId);
  return useOwnedChatBinding({
    ownedSession: projectSession,
    ownerLabel: "project",
    prOwner: { kind: "project", projectId },
    title: project?.title,
    common: { accounts, resolveAccountId },
  });
}
