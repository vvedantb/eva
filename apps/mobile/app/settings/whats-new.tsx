import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconSparkles } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer } from "@vvedantb/native-ui/layout";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import dayjs from "dayjs";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

type ChangelogEntry = FunctionReturnType<typeof api.changelog.listChangelog>[number];

/**
 * Settings → What's New, as the web page: every published "Eva Weekly
 * Changelog" entry, newest first, the newest marked Latest, each a card with
 * its week and Markdown (admins also see its email feedback). While the newest
 * is unread (the web pop-up and the row's dot), "Yes, I've read this" on top
 * marks it read, as the web dialog's button.
 */
export default function WhatsNewScreen() {
  const entries = useQuery(api.changelog.listChangelog, {});
  const latest = useQuery(api.changelog.getLatestChangelog, {});
  const dismiss = useMutation(api.changelog.dismissChangelog).withOptimisticUpdate((store) => {
    const current = store.getQuery(api.changelog.getLatestChangelog, {});
    if (current) store.setQuery(api.changelog.getLatestChangelog, {}, { ...current, show: false });
  });

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="What's New" fallbackHref="/settings" />
      {entries === undefined ? (
        <CenteredSpinner label="Loading updates" />
      ) : entries.length === 0 ? (
        <EmptyState icon={IconSparkles} title="Nothing new yet" />
      ) : (
        <ScreenContainer>
          <View className="gap-4">
            {latest?.show === true ? (
              <Button onPress={() => void dismiss({})}>Yes, I've read this</Button>
            ) : null}
            {entries.map((entry, index) => (
              <ChangelogCard key={entry.id} entry={entry} latest={index === 0} />
            ))}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function ChangelogCard({ entry, latest }: { entry: ChangelogEntry; latest: boolean }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="overflow-hidden rounded-2xl" style={{ backgroundColor: theme.card }}>
      <View className="flex-row items-center justify-between gap-2 px-4 py-3" style={{ borderBottomWidth: 1, borderColor: theme.border }}>
        <Text className="font-instrument-sans-semibold text-sm" style={{ color: theme.foreground, fontWeight: "600" }}>
          {`Week of ${dayjs(entry.publishedAt).format("MMM D, YYYY")}`}
        </Text>
        {latest ? (
          <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: withAlpha(theme.primary, 0.1) }}>
            <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.primary, fontWeight: "500" }}>
              Latest
            </Text>
          </View>
        ) : null}
      </View>
      {entry.feedback ? (
        <View className="mx-4 mt-3 gap-0.5 rounded-xl px-3 py-2" style={{ backgroundColor: theme.secondary }}>
          <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
            Email feedback
            <Text className="font-instrument-sans" style={{ color: theme.mutedForeground, fontWeight: "400" }}>
              {" · admins only"}
            </Text>
          </Text>
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
            {`Top pick “${entry.feedback.topPick.title}”: 👍 ${entry.feedback.topPick.up} · 👎 ${entry.feedback.topPick.down}`}
          </Text>
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
            {`Whole email: 😍 ${entry.feedback.email.love} · 🙂 ${entry.feedback.email.ok} · 😐 ${entry.feedback.email.meh}`}
          </Text>
        </View>
      ) : null}
      <View className="px-4 py-3">
        <Markdown>{entry.content}</Markdown>
      </View>
    </View>
  );
}
