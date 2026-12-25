import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { projectTaskFacts } from "@eva/shared/projectView";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Pressable, Text, View } from "react-native";
import type { Chat } from "@/chat/useChatModelPick";
import { useOpenPr } from "@/reviews/PullRequestsSheet";
import { PrIcon } from "@/sessions/SessionListRow";
import { useScheme } from "@/ui/theme";

export type ProjectTaskRow = FunctionReturnType<typeof api.sessions.listByProject>[number];

export function useProjectTaskRow(chat: Chat | null | undefined): ProjectTaskRow | undefined {
  const sessionId = chat?.session?.id;
  const projectId = chat?.session?.projectId;
  const rows = useQuery(
    api.sessions.listByProject,
    projectId ? { projectId, archived: chat?.archived === "task" } : "skip",
  );
  return rows?.find((row) => row._id === sessionId);
}

export function ProjectTaskFacts({ task }: { task: ProjectTaskRow }) {
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const repos = useQuery(api.githubRepos.list, {});
  const prs = useQuery(api.pullRequests.listForOwner, hideGitDetails ? "skip" : { owner: { kind: "session", sessionId: task._id } });
  const openPr = useOpenPr();
  const facts = projectTaskFacts(task, repos ?? [], prs ?? []);
  return (
    <View className="flex-row items-center gap-1.5 overflow-hidden">
      <Text numberOfLines={1} className="shrink font-instrument-sans text-xs" style={{ color: muted }}>
        {facts.text}
      </Text>
      {facts.prs.map((pr) => (
        <View key={pr.prUrl} className="flex-row items-center gap-1.5">
          <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
            ·
          </Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Pull request ${pr.label}`}
            onPress={() => openPr(pr.prUrl, pr.repoId)}
            hitSlop={8}
            className="flex-row items-center gap-1 active:opacity-70"
          >
            <PrIcon state={pr.state} scheme={scheme} size={12} />
            <Text numberOfLines={1} className="font-instrument-sans text-xs" style={{ color: muted }}>
              {pr.label}
            </Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
