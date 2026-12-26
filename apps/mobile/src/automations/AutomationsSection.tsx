import { api } from "@eva/backend";
import { sortSessionsForSidebar } from "@eva/shared";
import { usePerAppRows } from "@eva/shared/appFilter";
import { groupAutomations, type AutomationGroup } from "@eva/shared/automations";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronDown, IconChevronRight, IconRobot, IconSparkles } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { EmptyState, ListDivider } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AutomationRowSheet, type RowSheet } from "@/automations/AutomationRowSheet";
import { AppMark, type App } from "@/ui/AppFilter";
import { repoName } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";

type AutomationRow = FunctionReturnType<typeof api.automations.list>[number];

type Row = { automation: AutomationRow; app: App };

/**
 * Every app's automations, newest first, as the web's Automations rail. One
 * that exists in several apps is a single row that opens to those apps. A
 * paused automation's title is muted.
 */
export function AutomationsSection() {
  const repos = useQuery(api.githubRepos.list, {});
  const automations = usePerAppRows<AutomationRow>(api.automations.list, "automations", repos?.map((repo) => repo._id));
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  if (repos === undefined || automations === undefined) return null;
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
      data={groupAutomations(rows.map(({ automation, app }) => ({ ...automation, app })))}
      ListHeaderComponent={<HubRow />}
      keyExtractor={(group) => group.key}
      {...LIST_WINDOW}
      ItemSeparatorComponent={ListDivider}
      renderItem={({ item }) =>
        item.members.length === 1 ? (
          <AutomationListRow automation={item.members[0]} label={item.title} />
        ) : (
          <AutomationGroupRow group={item} />
        )
      }
      contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
    />
  );
}

function AutomationGroupRow({ group }: { group: AutomationGroup<AutomationRow & { app: App }> }) {
  const [open, setOpen] = useState(false);
  const theme = EVA_THEME[useScheme()];
  const appCount = new Set(group.members.map((member) => member.repoId)).size;
  const Chevron = open ? IconChevronDown : IconChevronRight;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${group.title}, ${appCount} ${appCount === 1 ? "app" : "apps"}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
      >
        <Chevron size={14} color={theme.mutedForeground} />
        <Text
          numberOfLines={1}
          className="font-instrument-sans min-w-0 flex-1 text-sm"
          style={{ color: group.members.some((member) => member.enabled) ? theme.foreground : theme.mutedForeground }}
        >
          {group.title}
        </Text>
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
          {appCount}
        </Text>
      </Pressable>
      {open ? (
        <View className="pl-6">
          {group.members.map((member) => (
            <AutomationListRow key={member._id} automation={member} label={repoName(member.app)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function AutomationListRow({ automation, label }: { automation: AutomationRow & { app: App }; label: string }) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const { app } = automation;
  const [sheet, setSheet] = useState<RowSheet>("closed");
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${automation.enabled ? "on" : "off"}`}
        onPress={() => router.push({ pathname: "/automation/[automationId]", params: { automationId: automation._id, repo: app._id } })}
        onLongPress={() => setSheet("actions")}
        className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
      >
        <AppMark app={app} size={14} />
        <Text
          numberOfLines={1}
          className="font-instrument-sans min-w-0 flex-1 text-sm"
          style={{ color: automation.enabled ? theme.foreground : theme.mutedForeground }}
        >
          {label}
        </Text>
      </Pressable>
      <AutomationRowSheet automation={automation} sheet={sheet} onChange={setSheet} />
    </>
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
