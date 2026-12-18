import { api, type Id } from "@eva/backend";
import { useQuery } from "convex/react";
import { View } from "react-native";
import { ModelChip } from "@/chat/ModelChip";
import { useChatModelPick } from "@/chat/useChatModelPick";

export function TaskModelRow({ taskId, repoId, readOnly }: { taskId: Id<"agentTasks">; repoId: Id<"githubRepos">; readOnly: boolean }) {
  const chat = useQuery(api.chats.get, { target: taskId });
  const modelPick = useChatModelPick(taskId, chat);
  if (readOnly || !modelPick.pick) return null;
  return (
    <View accessibilityLabel="Model" className="min-h-12 flex-row items-center px-2">
      <ModelChip repoId={repoId} {...modelPick.pick} />
    </View>
  );
}
