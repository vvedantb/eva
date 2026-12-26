import { api } from "@eva/backend";
import { usePerAppLists } from "@eva/shared/appFilter";
import { describeCron, describeTrigger, mergeSystemAutomations, type HubAutomation } from "@eva/shared/automations";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconBolt,
  IconBook,
  IconBug,
  IconCheck,
  IconClock,
  IconEye,
  IconBrandGithub,
  IconFileText,
  IconAt,
  IconMessageCircle,
  IconMoon,
  IconPlus,
  IconRadioactive,
  IconRocket,
  IconSitemap,
  IconSparkles,
  IconTestPipe,
  IconTicket,
  IconTool,
  type IconProps,
} from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { Button, CenteredSpinner, HeaderIconButton, SheetRow } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState, type ComponentType } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNewAutomation } from "@/automations/useNewAutomation";
import { FooterSheet } from "@/chat/ComposerFooter";
import { AppMark, AppSection, appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { RepoLogo } from "@/ui/RepoLogo";
import { repoName } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

type Entry = FunctionReturnType<typeof api.automations.listSystemAutomations>[number];
type Automation = FunctionReturnType<typeof api.automations.list>[number];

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
  "deploy-failure-fix": IconRocket,
  "issue-to-task": IconTicket,
  "memory-dreaming": IconMoon,
};

export default function AutomationsHubScreen() {
  const { selected } = useAppFilter();
  const theme = EVA_THEME[useScheme()];
  const newAutomation = useNewAutomation(selected?._id);

  return (
    <View className="flex-1">
      <RouterStackPageHeader
        title="Automations Hub"
        fallbackHref={{ pathname: "/more", params: { section: "automations" } }}
        headerRight={
          <HeaderIconButton label="New automation" onPress={newAutomation.open}>
            <IconPlus size={18} color={theme.foreground} />
          </HeaderIconButton>
        }
      />
      <AppSection icon={IconSparkles}>{({ apps }) => <HubCards apps={apps} />}</AppSection>
      {newAutomation.dialog}
    </View>
  );
}

/** The built-in automations of the app filter's apps. */
function HubCards({ apps }: { apps: App[] }) {
  const insets = useSafeAreaInsets();
  const theme = EVA_THEME[useScheme()];
  const entries = usePerAppLists<Entry>(api.automations.listSystemAutomations, "systemAutomations", appIds(apps));
  const automations = usePerAppLists<Automation>(api.automations.list, "automations", appIds(apps));
  const install = useMutation(api.automations.installSystemAutomation);
  const uninstall = useMutation(api.automations.uninstallSystemAutomation);
  if (entries === undefined) return <CenteredSpinner label="Loading automations" />;
  const cards = mergeSystemAutomations(apps.map((app) => ({ app, entries: entries.get(app._id) ?? [] })));
  const installed = cards.filter((card) => card.installs.length > 0).length;
  const idOf = (app: App, numId: number | null) =>
    automations?.get(app._id)?.find((automation) => numId !== null && automation.numId === numId)?._id;

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>
      <Text className="font-instrument-sans self-end text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
        {`${installed} of ${cards.length} installed`}
      </Text>
      {cards.map((card) => (
        <HubCard
          key={card.entry.key}
          card={card}
          oneApp={apps.length === 1}
          idOf={idOf}
          onInstall={(app) =>
            install({ repoId: app._id, key: card.entry.key }).catch(() => toast.error("Couldn't install automation", { id: "system-automation-install" }))
          }
          onUninstall={(app) =>
            uninstall({ repoId: app._id, key: card.entry.key }).catch(() => toast.error("Couldn't uninstall automation", { id: "system-automation-uninstall" }))
          }
        />
      ))}
    </ScrollView>
  );
}

function HubCard({
  card,
  oneApp,
  idOf,
  onInstall,
  onUninstall,
}: {
  card: HubAutomation<App, Entry>;
  oneApp: boolean;
  idOf: (app: App, numId: number | null) => Automation["_id"] | undefined;
  onInstall: (app: App) => void;
  onUninstall: (app: App) => void;
}) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const [choosing, setChoosing] = useState(false);
  const { entry, installs, missing } = card;
  const only = oneApp ? installs[0] : undefined;
  const EntryIcon = ENTRY_ICONS[entry.key] ?? IconSparkles;
  const schedule = describeCron(only?.entry.cronSchedule ?? entry.cronSchedule);
  const eventText = describeTrigger(entry.trigger);
  const open = (app: App, numId: number | null) => {
    const automationId = idOf(app, numId);
    if (automationId) router.push({ pathname: "/automation/[automationId]", params: { automationId, repo: app._id } });
  };
  const [first] = missing;
  return (
    <View className="overflow-hidden rounded-2xl" style={{ backgroundColor: theme.card }}>
      <View className="gap-3 p-4">
        <View className="flex-row items-start gap-3">
          <View
            className="size-9 items-center justify-center rounded-lg"
            style={{ backgroundColor: installs.length > 0 ? withAlpha(theme.primary, 0.1) : theme.muted }}
          >
            <EntryIcon size={18} color={installs.length > 0 ? theme.primary : theme.mutedForeground} />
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
        {only !== undefined || entry.readOnly || eventText !== null ? (
          <View className="flex-row flex-wrap gap-1.5">
            {eventText !== null ? (
              <Chip icon={IconBolt} label={eventText} />
            ) : only !== undefined ? (
              <Chip icon={IconClock} label={schedule.valid ? schedule.text : only.entry.cronSchedule} />
            ) : null}
            {entry.readOnly ? <Chip icon={IconEye} label="Report only" /> : null}
          </View>
        ) : null}
      </View>
      <View className="min-h-12 flex-row items-center justify-between gap-2 px-4 py-1.5" style={{ backgroundColor: theme.muted }}>
        {only !== undefined ? (
          <>
            <View className="flex-row items-center gap-1.5">
              <IconCheck size={13} color={theme.success} />
              <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.success, fontWeight: "500" }}>
                Installed
              </Text>
            </View>
            <View className="flex-row items-center gap-1">
              {idOf(only.app, only.entry.numId) ? (
                <Button size="sm" variant="ghost" fullWidth={false} onPress={() => open(only.app, only.entry.numId)}>
                  Open
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" fullWidth={false} onPress={() => onUninstall(only.app)}>
                Uninstall
              </Button>
            </View>
          </>
        ) : (
          <>
            <View className="min-w-0 flex-1 flex-row flex-wrap gap-1.5">
              {installs.map(({ app, entry: copy }) => (
                <Pressable
                  key={app._id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open in ${repoName(app)}`}
                  onPress={() => open(app, copy.numId)}
                  className="min-h-9 flex-row items-center gap-1.5 rounded-full px-2 active:opacity-70"
                  style={{ backgroundColor: theme.card }}
                >
                  <AppMark app={app} size={14} />
                  <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                    {repoName(app)}
                  </Text>
                </Pressable>
              ))}
            </View>
            {first !== undefined ? (
              <Button size="sm" fullWidth={false} onPress={() => (oneApp ? onInstall(first) : setChoosing(true))}>
                Install
              </Button>
            ) : null}
          </>
        )}
      </View>
      <FooterSheet open={choosing} onOpenChange={setChoosing} title="Install in">
        {missing.map((app) => (
          <SheetRow
            key={app._id}
            icon={IconBrandGithub}
            leading={app.logoUrl ? <RepoLogo logoUrl={app.logoUrl} size={22} /> : undefined}
            title={repoName(app)}
            onPress={() => {
              onInstall(app);
              setChoosing(false);
            }}
          />
        ))}
      </FooterSheet>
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
