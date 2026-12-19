import { api, type Id } from "@eva/backend";
import { describeCron, describeTrigger } from "@eva/shared/automations";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconBolt,
  IconBook,
  IconBug,
  IconCheck,
  IconClock,
  IconEye,
  IconFileText,
  IconAt,
  IconMessageCircle,
  IconMoon,
  IconPlus,
  IconRadioactive,
  IconSitemap,
  IconSparkles,
  IconTestPipe,
  IconTicket,
  IconTool,
  type IconProps,
} from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { Button, CenteredSpinner, EmptyState, HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import type { ComponentType } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNewAutomation } from "@/automations/useNewAutomation";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

type Entry = FunctionReturnType<typeof api.automations.listSystemAutomations>[number];

const ENTRY_ICONS: Record<string, ComponentType<IconProps>> = {
  "daily-standup": IconFileText,
  "find-critical-bugs": IconBug,
  "add-test-coverage": IconTestPipe,
  "generate-docs": IconBook,
  "improve-code-structure": IconSitemap,
  "thermo-nuclear-code-review": IconRadioactive,
  "ci-autofix": IconTool,
  "review-responder": IconMessageCircle,
  "mention-responder": IconAt,
  "issue-to-task": IconTicket,
  "memory-dreaming": IconMoon,
};

export default function AutomationsHubScreen() {
  const { repos, repo: picked, setRepo } = useRepoParam();
  const repo = picked?._id;
  const insets = useSafeAreaInsets();
  const theme = EVA_THEME[useScheme()];
  const entries = useQuery(api.automations.listSystemAutomations, repo === undefined ? "skip" : { repoId: repo });
  const automations = useQuery(api.automations.list, repo === undefined ? "skip" : { repoId: repo });
  const install = useMutation(api.automations.installSystemAutomation);
  const uninstall = useMutation(api.automations.uninstallSystemAutomation);
  const newAutomation = useNewAutomation(repo);
  const installed = entries?.filter((entry) => entry.installed).length ?? 0;
  const idOf = (numId: number | null) => automations?.find((automation) => numId !== null && automation.numId === numId)?._id;

  return (
    <View className="flex-1">
      <RouterStackPageHeader
        title="Automations Hub"
        fallbackHref={{ pathname: "/projects", params: { section: "automations" } }}
        headerRight={
          <HeaderIconButton label="New automation" onPress={newAutomation.open}>
            <IconPlus size={18} color={theme.foreground} />
          </HeaderIconButton>
        }
      />
      {repos !== undefined && repos.length === 0 ? (
        <EmptyState icon={IconSparkles} title="No repos" description="Connect a repo on the web. It shows up here." />
      ) : repo === undefined || repos === undefined || picked === undefined || entries === undefined ? (
        <CenteredSpinner label="Loading automations" />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>
          <View className="flex-row items-center justify-between gap-3">
            <RepoPicker repos={repos} value={picked} onChange={setRepo} />
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
              {`${installed} of ${entries.length} installed`}
            </Text>
          </View>
          {entries.map((entry) => (
            <HubCard
              key={entry.key}
              entry={entry}
              repoId={repo}
              automationId={idOf(entry.numId)}
              onInstall={() =>
                install({ repoId: repo, key: entry.key }).then(
                  () => toast.success("Automation installed", { id: "system-automation-install" }),
                  () => toast.error("Couldn't install automation", { id: "system-automation-install" }),
                )
              }
              onUninstall={() =>
                uninstall({ repoId: repo, key: entry.key }).then(
                  () => toast.success("Automation removed", { id: "system-automation-uninstall" }),
                  () => toast.error("Couldn't uninstall automation", { id: "system-automation-uninstall" }),
                )
              }
            />
          ))}
        </ScrollView>
      )}
      {newAutomation.dialog}
    </View>
  );
}

function HubCard({
  entry,
  repoId,
  automationId,
  onInstall,
  onUninstall,
}: {
  entry: Entry;
  repoId: Id<"githubRepos">;
  automationId: Id<"automations"> | undefined;
  onInstall: () => void;
  onUninstall: () => void;
}) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const EntryIcon = ENTRY_ICONS[entry.key] ?? IconSparkles;
  const schedule = describeCron(entry.cronSchedule);
  const eventText = describeTrigger(entry.trigger);
  return (
    <View className="overflow-hidden rounded-2xl" style={{ backgroundColor: theme.card }}>
      <View className="gap-3 p-4">
        <View className="flex-row items-start gap-3">
          <View
            className="size-9 items-center justify-center rounded-lg"
            style={{ backgroundColor: entry.installed ? withAlpha(theme.primary, 0.1) : theme.muted }}
          >
            <EntryIcon size={18} color={entry.installed ? theme.primary : theme.mutedForeground} />
          </View>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
              {entry.title}
            </Text>
            <Text numberOfLines={2} className="font-instrument-sans mt-1 text-xs" style={{ color: theme.mutedForeground, lineHeight: 18 }}>
              {entry.blurb}
            </Text>
          </View>
        </View>
        {entry.installed || entry.readOnly || eventText !== null ? (
          <View className="flex-row flex-wrap gap-1.5">
            {eventText !== null ? (
              <Chip icon={IconBolt} label={eventText} />
            ) : entry.installed ? (
              <Chip icon={IconClock} label={schedule.valid ? schedule.text : entry.cronSchedule} />
            ) : null}
            {entry.readOnly ? <Chip icon={IconEye} label="Report only" /> : null}
          </View>
        ) : null}
      </View>
      <View className="min-h-12 flex-row items-center justify-between gap-2 px-4 py-1.5" style={{ backgroundColor: theme.muted }}>
        {entry.installed ? (
          <>
            <View className="flex-row items-center gap-1.5">
              <IconCheck size={13} color={theme.success} />
              <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.success, fontWeight: "500" }}>
                Installed
              </Text>
            </View>
            <View className="flex-row items-center gap-1">
              {automationId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  fullWidth={false}
                  onPress={() => router.push({ pathname: "/automation/[automationId]", params: { automationId, repo: repoId } })}
                >
                  Open
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" fullWidth={false} onPress={onUninstall}>
                Uninstall
              </Button>
            </View>
          </>
        ) : (
          <>
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              Not installed
            </Text>
            <Button size="sm" fullWidth={false} onPress={onInstall}>
              Install
            </Button>
          </>
        )}
      </View>
    </View>
  );
}

function Chip({ icon: ChipIcon, label }: { icon: ComponentType<IconProps>; label: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-center gap-1 rounded-full px-2 py-0.5" style={{ backgroundColor: theme.muted }}>
      <ChipIcon size={12} color={theme.mutedForeground} />
      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
        {label}
      </Text>
    </View>
  );
}
