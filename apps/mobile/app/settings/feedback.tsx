import { api } from "@eva/backend";
import { chatSourceLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconThumbDown, IconThumbUp } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import dayjs from "dayjs";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme } from "@/ui/theme";

type FeedbackRow = FunctionReturnType<typeof api.feedback.list>[number];

const ALL = "all";

function repoKey(row: FeedbackRow): string | null {
  return row.source ? `${row.source.owner}/${row.source.repo}` : null;
}

/**
 * Settings → Feedback, as the web page: every thumbs rating and agent
 * `submit_feedback` report you can see, newest first, filtered by Rating,
 * From and (with more than one) Repo, each a segmented control with All
 * first. A row with a chat opens it.
 */
export default function FeedbackScreen() {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const rows = useQuery(api.feedback.list, {});
  const [sentiment, setSentiment] = useState<string>(ALL);
  const [author, setAuthor] = useState<string>(ALL);
  const [repo, setRepo] = useState<string>(ALL);
  const repos = [...new Set((rows ?? []).map(repoKey).filter((key) => key !== null))].sort();
  const visible = (rows ?? []).filter(
    (row) =>
      (sentiment === ALL || row.sentiment === sentiment) &&
      (author === ALL || row.author === author) &&
      (repo === ALL || repoKey(row) === repo),
  );

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Feedback" fallbackHref="/settings" />
      {rows === undefined ? (
        <CenteredSpinner label="Loading feedback" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={IconThumbUp}
          title="No feedback yet"
          description="Thumbs on Eva replies and recaps, and feedback Eva sends when a chat goes well or badly, show up here."
        />
      ) : (
        <ScreenContainer>
          <View className="gap-4">
            <View className="gap-2">
              <Filter
                label="Rating"
                value={sentiment}
                options={[
                  { value: "positive", label: "Positive" },
                  { value: "negative", label: "Negative" },
                ]}
                onChange={setSentiment}
              />
              <Filter
                label="From"
                value={author}
                options={[
                  { value: "user", label: "Users" },
                  { value: "agent", label: "Eva" },
                ]}
                onChange={setAuthor}
              />
              {repos.length > 1 ? (
                <Filter label="Repo" value={repo} options={repos.map((key) => ({ value: key, label: key }))} onChange={setRepo} />
              ) : null}
            </View>
            {visible.length === 0 ? (
              <Text className="font-instrument-sans text-sm" style={{ color: muted }}>
                No feedback matches these filters.
              </Text>
            ) : (
              <View className="gap-2">
                {visible.map((row) => (
                  <FeedbackCard key={row._id} row={row} />
                ))}
              </View>
            )}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <View className="gap-1">
      <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
        {label}
      </Text>
      <SegmentedTabs value={value} options={[{ value: ALL, label: "All" }, ...options]} onChange={onChange} />
    </View>
  );
}

function FeedbackCard({ row }: { row: FeedbackRow }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const Icon = row.sentiment === "positive" ? IconThumbUp : IconThumbDown;
  const from = row.author === "agent" ? `Eva, in ${row.userName ?? "a user"}'s chat` : (row.userName ?? "A user");
  const source = row.source;
  const meta = [
    from,
    row.recapId ? "Recap" : null,
    source ? `${source.owner}/${source.repo} · ${chatSourceLabel(source)}` : null,
    dayjs(row.createdAt).format("MMM D, h:mm A"),
  ].filter((part) => part !== null);
  return (
    <Pressable
      accessibilityRole={source ? "button" : undefined}
      disabled={!source}
      onPress={() => {
        if (source) router.push({ pathname: "/chat/[target]", params: { target: source.id } });
      }}
      className="flex-row gap-3 rounded-2xl px-4 py-3 active:opacity-70"
      style={{ backgroundColor: theme.card }}
    >
      <View className="pt-0.5">
        <Icon size={16} color={theme.mutedForeground} accessibilityLabel={row.sentiment === "positive" ? "Positive" : "Negative"} />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text className="font-instrument-sans text-sm" style={{ color: row.comment ? theme.foreground : theme.mutedForeground }}>
          {row.comment ?? "No comment"}
        </Text>
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {meta.join(" · ")}
        </Text>
      </View>
    </Pressable>
  );
}
