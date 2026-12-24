import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { PREVIEW_COMMENTS_COPY, type PreviewCommentStatus } from "@eva/shared/previewComments";
import { IconMessageReply } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/primitives";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { CommentStatusLabel } from "@/chat/PreviewCommentMeta";
import { ThreadSummary } from "@/chat/ThreadSummary";
import { useScheme } from "@/ui/theme";

export interface ThreadCardThread {
  rootId: string;
  replyCount: number;
  lastReplyAt?: number;
}

/**
 * One thread's card: author and time, the post, then a footer with its
 * replies (or Reply when it has none) and any `actions`. Chat threads and
 * preview comments, in Replies and the comments sheet, all render through
 * this. A post that cannot have replies yet (a queued comment) passes no
 * `thread`, so its footer holds only its `actions`.
 */
export function ThreadCard({
  avatar,
  author,
  at,
  status,
  dimmed = false,
  thread,
  onOpenThread,
  actions,
  children,
}: {
  avatar: ReactNode;
  author: string;
  at: number;
  status?: PreviewCommentStatus | undefined;
  dimmed?: boolean;
  thread: ThreadCardThread | null;
  onOpenThread: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="gap-2 rounded-xl p-2.5" style={{ backgroundColor: theme.card, opacity: dimmed ? 0.7 : 1 }}>
      <View className="flex-row items-center gap-1.5">
        {avatar}
        <Text numberOfLines={1} className="shrink font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
          {author}
        </Text>
        <Text className="ml-auto text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
          {status ? <CommentStatusLabel status={status} /> : null}
          {compactRelativeTime(at)}
        </Text>
      </View>
      {children}
      {thread || actions ? (
        <View className="flex-row items-center gap-1">
          {!thread ? null : thread.replyCount > 0 ? (
            <ThreadSummary rootId={thread.rootId} replyCount={thread.replyCount} lastReplyAt={thread.lastReplyAt} onPress={onOpenThread} />
          ) : (
            <Button
              size="sm"
              variant="ghost"
              fullWidth={false}
              leftIcon={<IconMessageReply size={14} color={theme.foreground} />}
              onPress={onOpenThread}
            >
              {PREVIEW_COMMENTS_COPY.reply}
            </Button>
          )}
          {actions}
        </View>
      ) : null}
    </View>
  );
}
