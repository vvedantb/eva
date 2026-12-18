import { Redirect, useLocalSearchParams } from "expo-router";

export default function QuickTaskLink() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();
  return <Redirect href={{ pathname: "/chat/[target]", params: { target: taskId } }} />;
}
