import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { showsProjectTaskPrompt } from "@eva/shared/projectView";
import {
  SandboxChatPanel,
  type SandboxChatPanelProps,
} from "@/lib/components/chat/SandboxChatPanel";
import type { SandboxChatBinding } from "@/lib/components/chat/sandboxChatBinding";
import { useOwnedChatBinding } from "@/lib/components/chat/useOwnedChatBinding";
import { useTaskOwnerProviderAccounts } from "@/lib/hooks/useAvailableAiModels";
import { ProjectTaskPromptCard } from "@/lib/components/projects/ProjectTaskPromptCard";
import { RepliesPane } from "@/lib/components/chat/replies/RepliesPane";
import { useTaskSession } from "./useTaskSession";

export function TaskSandboxChatPanel({
  taskId,
  ...panel
}: SandboxChatPanelProps & { taskId: Id<"sessions"> }) {
  const binding = useTaskChatBinding(taskId);
  const task = useQuery(api.sessions.getWork, { id: taskId });
  return (
    <SandboxChatPanel
      binding={binding}
      emptyState={
        task && showsProjectTaskPrompt(task) ? (
          <ProjectTaskPromptCard taskId={taskId} />
        ) : undefined
      }
      {...panel}
    />
  );
}

export function TaskRepliesPane({ taskId }: { taskId: Id<"sessions"> }) {
  const binding = useTaskChatBinding(taskId);
  return <RepliesPane binding={binding} active />;
}

export function useTaskChatBinding(
  taskId: Id<"sessions">,
): SandboxChatBinding {
  const task = useQuery(api.sessions.getWork, { id: taskId });
  const taskSession = useTaskSession(taskId, task);
  const accounts = useTaskOwnerProviderAccounts(taskId);
  return useOwnedChatBinding({
    ownedSession: taskSession,
    ownerLabel: "task",
    prOwner: { kind: "session", sessionId: taskId },
    title: task?.title,
    common: {
      accounts: accounts.options,
      resolveAccountId: accounts.resolveId,
    },
    stopTarget: { sessionId: taskId },
  });
}
