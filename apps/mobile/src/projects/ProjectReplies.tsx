import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconMessages } from "@tabler/icons-react-native";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { FlatList, Pressable, Text, View } from "react-native";
import { ThreadSummary } from "@/chat/ThreadSummary";
import { IconEva } from "@vvedantb/native-ui/brand";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { TimeAgo } from "@/ui/TimeAgo";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

/**
 * A project's Replies tab, as the web `ReplyThreadList` in the project
 * panel: the coordinator chat's messages that have replies, latest first
 * (`messages.listThreadSummaries`). Each card shows who wrote it (Eva or a
 * teammate) and when, the message's first lines and the reply count; a tap
 * opens the thread.
 */
export function ProjectReplies({ projectId, users }: { projectId: Id<"projects">; users: User[] | undefined }) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const owned = useQuery(api.sessions.getOwnedWithSeed, { owner: { kind: "project", projectId } });
  const chatId = owned?.session?.chatId;
  const threads = useQuery(api.messages.listThreadSummaries, chatId ? { parentId: chatId } : "skip");
  if (owned === undefined || (chatId !== undefined && threads === undefined)) return <CenteredSpinner label="Loading replies" />;
  if (!threads || threads.length === 0) {
    return (
      <View className="flex-1">
        <EmptyState icon={IconMessages} title="No replies yet." />
      </View>
    );
  }
  const open = (rootId: string) => router.push({ pathname: "/chat/[target]/thread/[rootId]", params: { target: projectId, rootId } });
  return (
    <FlatList
      data={threads}
      keyExtractor={(thread) => thread.rootId}
      contentContainerStyle={{ gap: 8, padding: 12 }}
      renderItem={({ item: thread }) => {
        const author = thread.authorId ? users?.find((user) => user._id === thread.authorId) : undefined;
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => open(thread.rootId)}
            className="rounded-2xl p-3 active:opacity-80"
            style={{ backgroundColor: theme.secondary }}
          >
            <View className="flex-row items-center gap-2 pb-1">
              {thread.authorId ? <InitialsAvatar user={author} size={16} /> : <IconEva title="Eva" size={16} />}
              {thread.authorId ? null : (
                <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
                  Eva
                </Text>
              )}
              <TimeAgo at={thread.rootAt} className="text-xs" style={{ color: theme.mutedForeground }} />
            </View>
            <Text numberOfLines={2} className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
              {thread.preview}
            </Text>
            <ThreadSummary className="mt-2" rootId={thread.rootId} replyCount={thread.replyCount} onPress={() => open(thread.rootId)} />
          </Pressable>
        );
      }}
    />
  );
}
