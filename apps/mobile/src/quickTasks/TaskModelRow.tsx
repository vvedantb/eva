import { api, type Id } from "@eva/backend";
import { useQuery } from "convex/react";
import { View } from "react-native";
import { ModelChip } from "@/chat/ModelChip";
import { useChatModelPick } from "@/chat/useChatModelPick";

/**
 * The task's Properties "Model" row, as the web `TaskModelRow` (#1585): the
 * model, traits and account the task runs on. It is the task chat's own pick
 * (`useChatModelPick` on the task's chat), so this row and the chat composer
 * always agree; a pick before the first run creates the task's chat. An
 * archived task shows no row, as nothing can be picked.
 */
export function TaskModelRow({ taskId, repoId, readOnly }: { taskId: Id<"agentTasks">; repoId: Id<"githubRepos">; readOnly: boolean }) {
  const chat = useQuery(api.chats.get, { target: taskId });
  const me = useQuery(api.auth.me, {});
  const modelPick = useChatModelPick(taskId, chat, me ?? undefined);
  if (readOnly || !modelPick.pick) return null;
  return (
    <View accessibilityLabel="Model" className="min-h-12 flex-row items-center px-2">
      <ModelChip repoId={repoId} {...modelPick.pick} />
    </View>
  );
}
