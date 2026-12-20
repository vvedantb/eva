import { api } from "@eva/backend";
import { githubRepoPrimaryApp, groupByGithubRepo, PR_LIST_STATES, type PullRequestListState } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconGitPullRequest } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { Button, EmptyState, ListDivider, SkeletonList, SkeletonRow } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { prListIconColour } from "@/reviews/prAppearance";
import { useActionResult } from "@/reviews/useActionResult";
import { timeAgo } from "@/ui/format";
import { AppMark, type App } from "@/ui/AppFilter";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme, XS_TRACKING } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";

type PullRequest = FunctionReturnType<typeof api.github.listReviewBatch>["rows"][number];

type Row = { app: App; pr: PullRequest };

type RepoResult = { status: "ready"; rows: Row[] } | { status: "error"; message: string };

type Loaded = { rows: Row[]; failure: string | null };

const STATE_LABEL: Record<PullRequestListState, string> = { open: "Open", closed: "Closed", all: "All" };

const META_TEXT = { fontSize: 12, lineHeight: 16, letterSpacing: XS_TRACKING };

/**
 * Every GitHub repo's pull requests in one list, most recently updated
 * first, as the web's Reviews rail. Apps of one monorepo share their PRs, so
 * each GitHub repo is loaded once and its rows show the repo's primary app.
 */
export function ReviewsSection() {
  const repos = useQuery(api.githubRepos.list, {});
  const listPullRequests = useAction(api.github.listReviewBatch);
  const [listState, setListState] = useState<PullRequestListState>("open");
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const primaries = groupByGithubRepo(repos ?? []).map(githubRepoPrimaryApp);
  const { state, reload } = useActionResult<Loaded>(
    repos === undefined ? null : `${primaries.map((app) => app._id).join(",")}:${listState}`,
    async () => {
      const results = await Promise.all(
        primaries.map((app) =>
          listPullRequests({ repoId: app._id, state: listState, full: true }).then(
            ({ rows }): RepoResult => ({ status: "ready", rows: rows.map((pr) => ({ app, pr })) }),
            (cause: Error): RepoResult => ({ status: "error", message: cause.message || "Couldn't load pull requests" }),
          ),
        ),
      );
      const failure = results.find((result) => result.status === "error");
      if (failure && results.every((result) => result.status === "error")) throw new Error(failure.message);
      const rows = results
        .flatMap((result) => (result.status === "ready" ? result.rows : []))
        .sort((a, b) => new Date(b.pr.updatedAt).getTime() - new Date(a.pr.updatedAt).getTime());
      return { rows, failure: failure?.message ?? null };
    },
    "Couldn't load pull requests",
  );

  if (repos === undefined) return <PullRequestPlaceholders />;
  if (repos.length === 0) {
    return <EmptyState icon={IconGitPullRequest} title="No repos" description="Connect a repo on the web. It shows up here." />;
  }

  return (
    <View className="flex-1">
      <View className="px-4 pb-2">
        <SegmentedTabs
          value={listState}
          options={PR_LIST_STATES.map((value) => ({ value, label: STATE_LABEL[value] }))}
          onChange={setListState}
        />
      </View>
      {state.status === "loading" ? (
        <PullRequestPlaceholders />
      ) : state.status === "error" ? (
        <EmptyState
          icon={IconGitPullRequest}
          title={state.message}
          action={
            <Button size="sm" variant="secondary" fullWidth={false} onPress={reload}>
              Retry
            </Button>
          }
        />
      ) : (
        <>
          {state.data.failure === null ? null : <PartialFailure message={state.data.failure} onRetry={reload} />}
          {state.data.rows.length === 0 ? (
            <EmptyState
              icon={IconGitPullRequest}
              title={`No ${listState === "all" ? "" : `${listState} `}pull requests`}
            />
          ) : (
            <FlatList
              {...LIST_WINDOW}
              data={state.data.rows}
              keyExtractor={({ app, pr }) => `${app._id}-${pr.number}`}
              ItemSeparatorComponent={ListDivider}
              renderItem={({ item }) => <PullRequestRow {...item} />}
              contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
            />
          )}
        </>
      )}
    </View>
  );
}

function PartialFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-center gap-3 px-4 py-2">
      <Text numberOfLines={2} className="font-instrument-sans min-w-0 flex-1" style={{ ...META_TEXT, color: theme.destructive }}>
        {message}
      </Text>
      <Button size="sm" variant="secondary" fullWidth={false} onPress={onRetry}>
        Retry
      </Button>
    </View>
  );
}

function PullRequestPlaceholders() {
  return (
    <SkeletonList
      label="Loading pull requests"
      renderRow={(row) => <SkeletonRow index={row} leading={14} lines={2} minHeight={64} />}
    />
  );
}

function PullRequestRow({ app, pr }: Row) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const updatedAt = new Date(pr.updatedAt).getTime();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`#${pr.number} ${pr.title}`}
      onPress={() =>
        router.push({ pathname: "/review/[repoId]/[prNumber]", params: { repoId: app._id, prNumber: String(pr.number) } })
      }
      className="min-h-16 justify-center gap-0.5 px-4 py-3 active:opacity-70"
    >
      <View className="flex-row items-center gap-1.5">
        <AppMark app={app} size={14} />
        <Text
          numberOfLines={1}
          className="font-instrument-sans-medium min-w-0 flex-1 text-sm"
          style={{ color: theme.foreground, fontWeight: "500", letterSpacing: XS_TRACKING }}
        >
          {pr.title}
        </Text>
      </View>
      <View className="flex-row items-center gap-1.5 pl-5">
        <IconGitPullRequest size={12} color={prListIconColour(pr, scheme)} />
        <Text className="font-instrument-sans" style={{ ...META_TEXT, color: theme.mutedForeground }}>
          {`#${pr.number}`}
        </Text>
        {pr.authorLogin ? (
          <Text numberOfLines={1} className="font-instrument-sans min-w-0 shrink" style={{ ...META_TEXT, color: theme.mutedForeground }}>
            {pr.authorLogin}
          </Text>
        ) : null}
        <Text
          className="font-instrument-sans ml-auto"
          style={{ ...META_TEXT, color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}
        >
          {timeAgo(updatedAt)}
        </Text>
      </View>
    </Pressable>
  );
}
