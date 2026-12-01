import { api, DAILY_STANDUP_KEY, type Id } from "@eva/backend";
import { standupEntryHeading, standupEntryTime } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useStandupTimeline } from "@eva/shared/standupTimeline";
import { IconPlus, IconSunrise } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { Button, EmptyState, SkeletonList, SkeletonRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useMutation, useQuery } from "convex/react";
import { useEffect } from "react";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProjectRepo } from "@/projects/ProjectsSection";
import { RepoSection } from "@/ui/RepoPicker";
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
 * The pager keeps every section mounted, so it waits for `active`. The repo
 * comes from `useProjectRepo`, as the web page reads it from `useRepo`, so
 * the effect is not driven by a `repoId` argument. It only writes while one
 * is unread.
 */
export function useMarkStandupsRead(active: boolean) {
  const { repo } = useProjectRepo();
  const repoId = repo?._id;
  const status = useQuery(api.today.standupStatus, repoId && active ? { repoId } : "skip");
  const markRead = useMutation(api.today.markStandupsRead);
  const unreadAt = status?.unreadAt ?? null;
  useEffect(() => {
    if (!repoId || unreadAt === null) return;
    void markRead({ repoId });
  }, [repoId, unreadAt, markRead]);
}

/**
 * The web Today page (`TodayClient`) for one repo: every published Daily
 * standup as a timeline, a rail down the left with a dot per entry (the
 * newest in the primary colour), each a card with its day and publish time
 * over the summary, its headings as quiet labels (`headings="label"`), paged on the server with
 * "Load older" (`useStandupTimeline`, as the web).
 * With no standups yet: "No standups yet" while the automation is on, else
 * the web's "Daily standup is off" with "Turn on Daily standup"
 * (`automations.installSystemAutomation`).
 */
export function TodaySection() {
  return (
    <RepoSection icon={IconSunrise} placeholder={<StandupPlaceholders />}>
      {(repo) => <StandupList repoId={repo._id} />}
    </RepoSection>
  );
}

function StandupList({ repoId }: { repoId: Id<"githubRepos"> }) {
  const timeline = useStandupTimeline([repoId]);
  const status = useQuery(api.today.standupStatus, { repoId });
  const install = useMutation(api.automations.installSystemAutomation);
  const entries = timeline.status === "loading" ? undefined : timeline.rows;
  const theme = EVA_THEME[useScheme()];
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  if (entries === undefined || status === undefined) return <StandupPlaceholders />;
  if (entries.length === 0 && status?.enabled === true) {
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
        description="Turn on the Daily standup automation and eva will post a short summary of what shipped here every morning."
        action={
          <Button
            size="sm"
            fullWidth={false}
            leftIcon={<IconPlus size={16} color={theme.primaryForeground} />}
            onPress={() => {
              install({ repoId, key: DAILY_STANDUP_KEY }).then(
                () => toast.success("Daily standup switched on", { id: "daily-standup-install" }),
                () => toast.error("Couldn't switch on Daily standup", { id: "daily-standup-install" }),
              );
            }}
          >
            Turn on Daily standup
          </Button>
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
              <Text accessibilityRole="header" className="font-instrument-sans-semibold text-sm" style={{ fontWeight: "600", color: theme.foreground }}>
                {standupEntryHeading(entry.publishedAt)}
              </Text>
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
