import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { participantNames, ROUTED_COPY, routedSourceLabel } from "@eva/shared/routedThreads";
import { IconArrowUp, IconArrowUpRight, IconCheck, IconChevronLeft, IconChevronRight, IconInfoCircle } from "@tabler/icons-react-native";
import { Spinner } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { TimeAgo } from "@/ui/TimeAgo";
import { useScheme } from "@/ui/theme";

type RoutedThread = FunctionReturnType<typeof api.routedThreads.listWaitingForMe>[number];

/**
 * The web `RoutedQuestionDock` above Manager Ave's composer: questions Eva
 * routed to you, one card at a time with "N of M" and back / next. A card
 * shows the question, "Why Eva is asking" (folded), who else was asked or
 * replied, the replies so far, an answer box with Send, "Resolve without
 * answering" and a link to the chat it came from. It sits above the composer,
 * so you can still talk to Ave while questions wait.
 */
export function RoutedQuestionDock() {
  const threads = useQuery(api.routedThreads.listWaitingForMe, {});
  if (!threads || threads.length === 0) return null;
  return <QuestionPager threads={threads} />;
}

function QuestionPager({ threads }: { threads: RoutedThread[] }) {
  const theme = EVA_THEME[useScheme()];
  const [currentId, setCurrentId] = useState<string>(threads[0]._id);
  const [lastIndex, setLastIndex] = useState(0);
  const found = threads.findIndex((thread) => thread._id === currentId);
  const index = found >= 0 ? found : Math.min(lastIndex, threads.length - 1);
  if (index !== lastIndex) setLastIndex(index);
  const thread = threads[index];
  const go = (next: number) => setCurrentId(threads[next]._id);
  return (
    <View className="mx-3 mb-2 rounded-2xl border p-3" style={{ borderColor: theme.border, backgroundColor: theme.card }}>
      <View className="mb-2 flex-row items-center gap-2">
        <Text numberOfLines={1} className="font-instrument-sans min-w-0 flex-1 text-xs" style={{ color: theme.mutedForeground }}>
          {`${ROUTED_COPY.questionFor} · ${routedSourceLabel(thread)}${thread.sourceTitle ? ` · ${thread.sourceTitle}` : ""}`}
        </Text>
        {threads.length > 1 ? (
          <View className="flex-row items-center gap-1">
            <Text className="font-instrument-sans mr-1 text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
              {`${index + 1} of ${threads.length}`}
            </Text>
            <PagerButton label="Previous question" disabled={index === 0} onPress={() => go(index - 1)}>
              <IconChevronLeft size={16} color={theme.mutedForeground} />
            </PagerButton>
            <PagerButton label="Next question" disabled={index === threads.length - 1} onPress={() => go(index + 1)}>
              <IconChevronRight size={16} color={theme.mutedForeground} />
            </PagerButton>
          </View>
        ) : null}
      </View>
      <QuestionCard key={thread._id} thread={thread} />
    </View>
  );
}

function PagerButton({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      className="size-8 items-center justify-center rounded-lg active:opacity-70"
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      {children}
    </Pressable>
  );
}

function TeammateChips({ teammates }: { teammates: readonly { userId: string; name: string; needsReply: boolean }[] }) {
  const theme = EVA_THEME[useScheme()];
  const replied = teammates.filter((person) => !person.needsReply);
  const pending = teammates.filter((person) => person.needsReply);
  if (teammates.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-1.5">
      {replied.length > 0 ? (
        <View className="flex-row items-center gap-1 rounded-full px-2 py-0.5" style={{ backgroundColor: theme.secondary }}>
          <IconCheck size={12} color={theme.success} />
          <Text className="font-instrument-sans text-xs" style={{ color: theme.success }}>
            {`${participantNames(replied)} replied`}
          </Text>
        </View>
      ) : null}
      {pending.length > 0 ? (
        <View className="rounded-full px-2 py-0.5" style={{ backgroundColor: theme.secondary }}>
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {`${replied.length > 0 ? "Waiting on" : "Also asked"} ${participantNames(pending)}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function QuestionCard({ thread }: { thread: RoutedThread }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const messages = useQuery(api.routedThreads.listMessages, { threadId: thread._id });
  const me = useQuery(api.auth.me, {});
  const reply = useMutation(api.routedThreads.reply);
  const resolve = useMutation(api.routedThreads.resolve);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  const teammates = me === undefined ? [] : thread.participants.filter((participant) => participant.userId !== me);
  const briefing = messages?.find((message) => message.authorKind === "eva");
  const replies = messages?.filter((message) => message !== briefing) ?? [];
  const canSend = !sending && draft.trim().length > 0;

  const send = () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    reply({ threadId: thread._id, body })
      .then(() => {
        setDraft("");
        toast.success(ROUTED_COPY.replySent, { id: "routed-reply" });
      })
      .catch(() => toast.error(ROUTED_COPY.replyFailed, { id: "routed-reply" }))
      .then(() => setSending(false));
  };

  return (
    <View className="gap-2.5">
      <ScrollView style={{ maxHeight: 280 }} contentContainerClassName="gap-2.5" nestedScrollEnabled>
        <Text className="font-instrument-sans-semibold text-[15px] leading-snug" style={{ color: theme.foreground, fontWeight: "600" }}>
          {thread.title}
        </Text>
        {briefing?.context ? (
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: whyOpen }}
              onPress={() => setWhyOpen(!whyOpen)}
              hitSlop={8}
              className="flex-row items-center gap-1 self-start active:opacity-70"
            >
              <IconInfoCircle size={13} color={theme.mutedForeground} />
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {ROUTED_COPY.whyAsking}
              </Text>
              <IconChevronRight size={12} color={theme.mutedForeground} style={{ transform: [{ rotate: whyOpen ? "90deg" : "0deg" }] }} />
            </Pressable>
            {whyOpen ? (
              <Text className="font-instrument-sans mt-1.5 rounded-lg px-2.5 py-2 text-xs leading-relaxed" style={{ color: theme.mutedForeground, backgroundColor: theme.secondary }}>
                {briefing.context}
              </Text>
            ) : null}
          </View>
        ) : null}
        <TeammateChips teammates={teammates} />
        {messages === undefined ? (
          <Spinner size="sm" accessibilityLabel={ROUTED_COPY.loading} />
        ) : (
          replies.map((message) => (
            <View key={message._id} className="border-l-2 pl-2.5" style={{ borderColor: theme.border }}>
              <View className="flex-row items-baseline gap-1.5">
                <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
                  {message.authorKind === "eva" ? "Eva" : (message.authorName ?? "Teammate")}
                </Text>
                <TimeAgo at={message.createdAt} className="text-xs" style={{ color: theme.mutedForeground }} />
              </View>
              <Text className="font-instrument-sans text-sm leading-relaxed" style={{ color: theme.foreground }}>
                {message.body}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
      <View className="flex-row items-end gap-2 rounded-3xl border py-1.5 pl-3.5 pr-1.5" style={{ borderColor: theme.border, backgroundColor: theme.background }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          multiline
          accessibilityLabel="Your answer"
          placeholder={ROUTED_COPY.answerPlaceholder}
          placeholderTextColor={theme.mutedForeground}
          className="font-instrument-sans min-h-8 flex-1 py-1 text-sm"
          style={{ color: theme.foreground, maxHeight: 128 }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ROUTED_COPY.sendAnswer}
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={send}
          hitSlop={6}
          className="size-8 items-center justify-center rounded-full"
          style={{ backgroundColor: theme.primary, opacity: canSend ? 1 : 0.4 }}
        >
          <IconArrowUp size={16} color={theme.primaryForeground} />
        </Pressable>
      </View>
      <View className="flex-row items-center justify-between gap-2 px-1">
        <Pressable
          accessibilityRole="button"
          onPress={() => void resolve({ threadId: thread._id }).catch(() => toast.error(ROUTED_COPY.resolveFailed, { id: "routed-resolve" }))}
          hitSlop={10}
          className="active:opacity-70"
        >
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {ROUTED_COPY.resolve}
          </Text>
        </Pressable>
        {thread.sourceHref ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: "/open", params: { href: thread.sourceHref, repo: thread.repoId } })}
            hitSlop={10}
            className="flex-row items-center gap-0.5 active:opacity-70"
          >
            <Text className="font-instrument-sans text-xs" style={{ color: withAlpha(theme.foreground, 0.7) }}>
              {`Open ${routedSourceLabel(thread)}`}
            </Text>
            <IconArrowUpRight size={12} color={withAlpha(theme.foreground, 0.7)} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
