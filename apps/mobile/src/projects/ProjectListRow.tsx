import { showsSandboxStatusDot, workItemMark, workItemSandbox } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { projectActivityAt } from "@eva/shared/projectView";
import type { WorkProjectRow } from "@eva/shared/workRows";
import { IconFolder } from "@tabler/icons-react-native";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { displayTitle } from "@/ui/format";
import { LIST_ROW_CLASS } from "@/ui/listRow";
import { RepoLogo } from "@/ui/RepoLogo";
import { RowStatus } from "@/ui/RowStatus";
import { RowTime } from "@/ui/RowTime";
import { useScheme } from "@/ui/theme";
import { projectHref } from "@/ui/screenTabs";

/** A project in the Work list. The folder before its title tells it from a session. */
export function ProjectListRow({ row, showApp, onLongPress }: { row: WorkProjectRow; showApp: boolean; onLongPress: () => void }) {
  const { project } = row;
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const mark = workItemMark(row);
  const sandbox = workItemSandbox(row);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={["Project", displayTitle(project.title), project.hasUnread ? "Unread" : undefined].filter(Boolean).join(", ")}
      onPress={() => router.push(projectHref({ projectId: project._id, repo: project.repoId }))}
      onLongPress={onLongPress}
      className={LIST_ROW_CLASS}
    >
      {mark === undefined && showApp ? (
        <View className="w-[18px] items-center">
          <RepoLogo logoUrl={row.repo.logoUrl} size={18} />
        </View>
      ) : mark === undefined && !showsSandboxStatusDot(sandbox, simpleSandboxControls) ? (
        <View className="w-[18px]" />
      ) : (
        <RowStatus
          awaitingAnswer={mark === "awaiting_answer"}
          working={mark === "running"}
          tone={sandbox === "active" ? "active" : "cancelled"}
        />
      )}
      <IconFolder size={14} color={theme.mutedForeground} />
      <Text numberOfLines={1} className="font-instrument-sans min-w-0 flex-1 text-sm" style={{ color: theme.foreground }}>
        {displayTitle(project.title)}
      </Text>
      {project.hasUnread ? <View className="size-1.5 rounded-full" style={{ backgroundColor: theme.primary }} /> : null}
      <RowTime at={projectActivityAt(project)} />
    </Pressable>
  );
}
