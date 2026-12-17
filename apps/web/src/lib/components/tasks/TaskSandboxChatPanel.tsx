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

/**
 * A task's sandbox chat. A project task in To Do with an empty chat shows its
 * prompt card there (`ProjectTaskPromptCard`).
 */
export function TaskSandboxChatPanel({
  taskId,
  ...panel
}: SandboxChatPanelProps & { taskId: Id<"agentTasks"> }) {
  const binding = useTaskChatBinding(taskId);
  const task = useQuery(api.agentTasks.get, { id: taskId });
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

/** A project task chat's Replies tab, shown on its own (no keep-alive). */
export function TaskRepliesPane({ taskId }: { taskId: Id<"agentTasks"> }) {
  const binding = useTaskChatBinding(taskId);
  return <RepliesPane binding={binding} active />;
}

/**
 * The task side of the sandbox chat: the Main chat of the task's own
 * session, whose sticky model, traits and account drive the composer. Every
 * run of the task is a task-mode turn in this chat
 * (`_agentTasks/taskRunTurn.ts`).
 */
export function useTaskChatBinding(
  taskId: Id<"agentTasks">,
): SandboxChatBinding {
  const task = useQuery(api.agentTasks.get, { id: taskId });
  const taskSession = useTaskSession(taskId, task);
  const accounts = useTaskOwnerProviderAccounts(taskId);
  return useOwnedChatBinding({
    ownedSession: taskSession,
    ownerLabel: "task",
    prOwner: { kind: "task", taskId },
    title: task?.title,
    common: {
      accounts: accounts.options,
      resolveAccountId: accounts.resolveId,
    },
    stopTarget: { taskId },
  });
}
