import { Redirect, useLocalSearchParams } from "expo-router";

/**
 * An old `/quick-task/<taskId>` link: a quick task is a session now, so it
 * opens that session's chat, which picks its Task or Sandbox tab.
 */
export default function QuickTaskLink() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();
  return <Redirect href={{ pathname: "/chat/[target]", params: { target: taskId } }} />;
}
