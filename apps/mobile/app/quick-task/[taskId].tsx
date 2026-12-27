import { Redirect, useLocalSearchParams } from "expo-router";
import { chatHref } from "@/ui/screenTabs";

export default function QuickTaskLink() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();
  return <Redirect href={chatHref(taskId)} />;
}
