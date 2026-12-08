import { api, DAILY_STANDUP_KEY, type Id } from "@eva/backend";
import { standupEntryHeading, standupEntryTime } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useStandupStatuses, useStandupTimeline } from "@eva/shared/standupTimeline";
import { IconBrandGithub, IconPlus, IconSunrise } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { Button, EmptyState, SkeletonList, SkeletonRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useMutation } from "convex/react";
import { useEffect } from "react";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppSection, appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { RepoLogo } from "@/ui/RepoLogo";
import { repoName } from "@/ui/RepoPicker";
import { copyText } from "@/ui/copyText";
import { useScheme, XS_TRACKING } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";

const RAIL_INSET = 24;
const DOT = 8;
const RING = 4;

/**
 * Opening the Today section reads every standup so far, as opening the web
 * Today page, so the web sidebar dot clears and the composer card turns to
 * "View Today". An effect, as the section also opens from `?section=` or the
 * last-used pill, not only a tap, and a standup that lands while Today is open is read on arrival.
 * The pager keeps every section mounted, so it waits for `active`. It reads
 * the shown apps (`useAppFilter`), as the web page, and only writes for the
 * ones with something unread.
 */
export function useMarkStandupsRead(active: boolean) {
  const { repos, apps } = useAppFilter();
  const repoIds = active && apps ? appIds(apps) : [];
  const statusOf = useStandupStatuses(repoIds);
  const markRead = useMutation(api.today.markStandupsRead);
  const unreadKey = repoIds.filter((repoId) => (statusOf(repoId)?.unreadAt ?? null) !== null).join(",");
  useEffect(() => {
    const unread = new Set(unreadKey.split(","));
    for (const repo of repos ?? []) if (unread.has(repo._id)) void markRead({ repoId: repo._id });
  }, [unreadKey, repos, markRead]);
}

/**
 * The web Today page (`TodayClient`) for one app or all (the app filter, as
 * the web; on "All apps" each card names its app): every published Daily
 * standup as a timeline, a rail down the left with a dot per entry (the
 * newest in the primary colour), each a card with its day and publish time
 * over the summary, its headings as quiet labels (`headings="label"`), paged on the server with
 * "Load older" (`useStandupTimeline`, as the web).
 * With no standups yet: "No standups yet" while the automation is on, else
 * the web's "Daily standup is off" with "Turn on Daily standup"
 * (`automations.installSystemAutomation`) once one app is picked, else "Pick
 * an app above to turn on its Daily standup.", as the web.
 */
export function TodaySection() {
  return (
    <AppSection icon={IconSunrise} placeholder={<StandupPlaceholders />}>
      {(filter) => (
        <StandupList repoIds={appIds(filter.apps)} selected={filter.selected} appOf={filter.showApp ? filter.appOf : undefined} />
      )}
    </AppSection>
  );
}

function StandupList({
  repoIds,
  selected,
  appOf,
}: {
  repoIds: Id<"githubRepos">[];
  selected: App | undefined;
  appOf?: (repoId: string) => App | undefined;
}) {
  const timeline = useStandupTimeline(repoIds);
  const statusOf = useStandupStatuses(repoIds);
  const statusLoaded = repoIds.every((repoId) => statusOf(repoId) !== undefined);
  const anyEnabled = repoIds.some((repoId) => statusOf(repoId)?.enabled === true);
  const install = useMutation(api.automations.installSystemAutomation);
  const entries = timeline.status === "loading" ? undefined : timeline.rows;
  const theme = EVA_THEME[useScheme()];
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  if (entries === undefined || !statusLoaded) return <StandupPlaceholders />;
  if (entries.length === 0 && anyEnabled) {
    return (
      <EmptyState
        icon={IconSunrise}
        title="No standups yet"
        description="The Daily standup automation is on — its first summary will show up here after the next scheduled run."
      />
    );
  }
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={IconSunrise}
        title="Daily standup is off"
        description={
          selected
            ? "Turn on the Daily standup automation and eva will post a short summary of what shipped here every morning."
            : "Pick an app above to turn on its Daily standup."
        }
        action={
          selected ? (
          <Button
            size="sm"
            fullWidth={false}
            leftIcon={<IconPlus size={16} color={theme.primaryForeground} />}
            onPress={() => {
              install({ repoId: selected._id, key: DAILY_STANDUP_KEY }).then(
                () => toast.success("Daily standup switched on", { id: "daily-standup-install" }),
                () => toast.error("Couldn't switch on Daily standup", { id: "daily-standup-install" }),
              );
            }}
          >
            Turn on Daily standup
          </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <FlatList
      {...LIST_WINDOW}
      data={entries}
      keyExtractor={(entry) => entry.id}
      onEndReached={timeline.status === "canLoadMore" ? timeline.loadMore : undefined}
      ListFooterComponent={
        timeline.status === "canLoadMore" || timeline.status === "loadingMore" ? (
          <Button
            size="sm"
            variant="secondary"
            fullWidth={false}
            loading={timeline.status === "loadingMore"}
            disabled={timeline.status === "loadingMore"}
            onPress={timeline.loadMore}
            className="self-center"
          >
            Load older
          </Button>
        ) : undefined
      }
      renderItem={({ item: entry, index }) => (
        <View style={{ borderLeftWidth: 1, borderLeftColor: theme.border, paddingLeft: RAIL_INSET, paddingBottom: 16 }}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              position: "absolute",
              left: -(DOT / 2 + RING) - 0.5,
              top: 16 - RING,
              width: DOT + RING * 2,
              height: DOT + RING * 2,
              borderRadius: DOT,
              borderWidth: RING,
              borderColor: theme.background,
              backgroundColor: index === 0 ? theme.primary : theme.border,
            }}
          />
          <View className="rounded-lg" style={{ backgroundColor: theme.card }}>
            <View className="flex-row items-center justify-between gap-2 px-4 py-3" style={{ borderBottomWidth: 1, borderBottomColor: theme.border }}>
              <View className="min-w-0 flex-1 flex-row items-center gap-2">
                <StandupApp app={appOf?.(entry.repoId)} />
                <Text accessibilityRole="header" className="font-instrument-sans-semibold shrink-0 text-sm" style={{ fontWeight: "600", color: theme.foreground }}>
                  {standupEntryHeading(entry.publishedAt)}
                </Text>
              </View>
              <Text
                className="font-instrument-sans text-xs"
                style={{ color: theme.mutedForeground, letterSpacing: XS_TRACKING, fontVariant: ["tabular-nums"] }}
              >
                {standupEntryTime(entry.publishedAt)}
              </Text>
            </View>
            <View className="px-4 py-3">
              <Markdown leading="normal" headings="label" onCopyCode={copyText} onCopyTable={copyText}>
                {entry.content}
              </Markdown>
            </View>
          </View>
        </View>
      )}
      contentContainerStyle={{ paddingLeft: 20, paddingRight: 16, paddingTop: 8, paddingBottom: tabBarReserve(largerText, insets.bottom) }}
    />
  );
}

function StandupApp({ app }: { app: App | undefined }) {
  const theme = EVA_THEME[useScheme()];
  if (!app) return null;
  return (
    <>
      <RepoLogo logoUrl={app.logoUrl} size={16} fallback={<IconBrandGithub size={16} color={theme.mutedForeground} />} />
      <Text numberOfLines={1} className="font-instrument-sans-semibold shrink text-sm" style={{ fontWeight: "600", color: theme.foreground }}>
        {repoName(app)}
      </Text>
      <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
        ·
      </Text>
    </>
  );
}

function StandupPlaceholders() {
  const card = EVA_THEME[useScheme()].card;
  return (
    <SkeletonList
      label="Loading standups"
      count={3}
      divided={false}
      className="pl-11 pr-4"
      renderRow={(row) => (
        <View className="mb-4 rounded-lg" style={{ backgroundColor: card }}>
          <SkeletonRow index={row} lines={2} trailing={false} minHeight={160} className="px-4" />
        </View>
      )}
    />
  );
}
