import { api, type Id } from "@eva/backend";
import { useQuery } from "convex/react";
import { View } from "react-native";
import { ModelChip } from "@/chat/ModelChip";
import { useChatModelPick } from "@/chat/useChatModelPick";

export function TaskModelRow({ sessionId, repoId, readOnly }: { sessionId: Id<"sessions">; repoId: Id<"githubRepos">; readOnly: boolean }) {
  const chat = useQuery(api.chats.get, { target: sessionId });
  const modelPick = useChatModelPick(sessionId, chat);
  if (readOnly || !modelPick.pick) return null;
  return (
    <View accessibilityLabel="Model" className="min-h-12 flex-row items-center px-2">
      <ModelChip repoId={repoId} {...modelPick.pick} />
    </View>
  );
}
