import { api, type Id } from "@eva/backend";
import { COMMENT_ORDER_KEYS, inCommentOrder } from "@eva/shared/commentOrder";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconMessages } from "@tabler/icons-react-native";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { FlatList, Pressable, Text, View } from "react-native";
import { CommentCard } from "@/chat/PreviewCommentsSheet";
import { PreviewCommentPage } from "@/chat/PreviewCommentMeta";
import { ThreadCard } from "@/chat/ThreadCard";
import { IconEva } from "@vvedantb/native-ui/brand";
import { CommentOrderButton, useCommentOrder } from "@/ui/CommentOrderButton";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

export function ProjectReplies({ projectId, users }: { projectId: Id<"projects">; users: User[] | undefined }) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const owned = useQuery(api.sessions.getOwnedWithSeed, { owner: { kind: "project", projectId } });
  const chatId = owned?.session?.chatId;
  const threads = useQuery(api.messages.listThreadSummaries, chatId ? { parentId: chatId } : "skip");
  const [order, setOrder] = useCommentOrder(COMMENT_ORDER_KEYS.replies);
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
      data={inCommentOrder(threads, order)}
      ListHeaderComponent={
        threads.length > 1 ? (
          <View className="flex-row justify-end">
            <CommentOrderButton order={order} onChange={setOrder} />
          </View>
        ) : undefined
      }
      keyExtractor={(thread) => thread.rootId}
      contentContainerStyle={{ gap: 8, padding: 12 }}
      renderItem={({ item: thread }) => {
        if (thread.kind === "preview") {
          const { comment } = thread;
          return (
            <CommentCard
              comment={comment}
              page={<PreviewCommentPage comment={{ text: comment.feedback, pagePath: comment.pagePath, pageTitle: comment.pageTitle }} />}
              onView={undefined}
              onOpenThread={open}
            />
          );
        }
        const author = thread.authorId ? users?.find((user) => user._id === thread.authorId) : undefined;
        return (
          <ThreadCard
            avatar={thread.authorId ? <InitialsAvatar user={author} size={16} /> : <IconEva title="Eva" size={16} />}
            author={thread.author}
            at={thread.rootAt}
            thread={thread}
            onOpenThread={() => open(thread.rootId)}
          >
            <Pressable accessibilityRole="button" onPress={() => open(thread.rootId)} className="active:opacity-80">
              <Text numberOfLines={4} className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
                {thread.preview}
              </Text>
            </Pressable>
          </ThreadCard>
        );
      }}
    />
  );
}
