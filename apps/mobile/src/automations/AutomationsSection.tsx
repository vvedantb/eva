import { api } from "@eva/backend";
import { sortSessionsForSidebar } from "@eva/shared";
import { usePerAppRows } from "@eva/shared/appFilter";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronRight, IconRobot, IconSparkles } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { EmptyState, ListDivider, SkeletonList, SkeletonRow } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppMark, type App } from "@/ui/AppFilter";
import { useScheme } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";

type AutomationRow = FunctionReturnType<typeof api.automations.list>[number];

type Row = { automation: AutomationRow; app: App };

/**
 * Every app's automations in one list, newest first, each row led by its
 * app's logo, as the web's Automations rail. A paused automation's title is
 * muted.
 */
export function AutomationsSection() {
  const repos = useQuery(api.githubRepos.list, {});
  const automations = usePerAppRows<AutomationRow>(api.automations.list, "automations", repos?.map((repo) => repo._id));
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  if (repos === undefined || automations === undefined) return <Placeholders />;
  if (repos.length === 0) {
    return <EmptyState icon={IconRobot} title="No repos" description="Connect a repo on the web. It shows up here." />;
  }
  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const seen = new Set<string>();
  const rows = sortSessionsForSidebar(automations, "created_at").flatMap((automation): Row[] => {
    const app = repoById.get(automation.repoId);
    if (!app || seen.has(automation._id)) return [];
    seen.add(automation._id);
    return [{ automation, app }];
  });
  if (rows.length === 0) {
    return (
      <View className="flex-1">
        <HubRow />
        <EmptyState icon={IconRobot} title="No automations yet" description="Create one with +, or install one from the Automations Hub." />
      </View>
    );
  }
  return (
    <FlatList
      data={rows}
      ListHeaderComponent={<HubRow />}
      keyExtractor={({ automation }) => automation._id}
      {...LIST_WINDOW}
      ItemSeparatorComponent={ListDivider}
      renderItem={({ item }) => <AutomationListRow {...item} />}
      contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
    />
  );
}

function AutomationListRow({ automation, app }: Row) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${automation.title}, ${automation.enabled ? "on" : "off"}`}
      onPress={() => router.push({ pathname: "/automation/[automationId]", params: { automationId: automation._id, repo: app._id } })}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
    >
      <AppMark app={app} size={14} />
      <Text
        numberOfLines={1}
        className="font-instrument-sans min-w-0 flex-1 text-sm"
        style={{ color: automation.enabled ? theme.foreground : theme.mutedForeground }}
      >
        {automation.title}
      </Text>
    </Pressable>
  );
}

function HubRow() {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push("/automations/hub")}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
      style={{ borderBottomWidth: 1, borderColor: theme.border }}
    >
      <IconSparkles size={16} color={theme.mutedForeground} />
      <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1 text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
        Automations Hub
      </Text>
      <IconChevronRight size={16} color={theme.mutedForeground} />
    </Pressable>
  );
}

function Placeholders() {
  return <SkeletonList label="Loading automations" count={8} renderRow={(row) => <SkeletonRow index={row} />} />;
}
