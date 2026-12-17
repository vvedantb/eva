import { api, type Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { groupPreviewCommentsByPage, isPreviewCommentResolved, PREVIEW_COMMENTS_COPY } from "@eva/shared/previewComments";
import { IconArrowBackUp, IconArrowUpRight, IconCheck, IconMessageReply } from "@tabler/icons-react-native";
import { useConversation } from "@vvedantb/native-ui/ai";
import { Button, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Image, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { ThreadSummary } from "@/chat/ThreadSummary";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme } from "@/ui/theme";

type PreviewComment = FunctionReturnType<typeof api.previewComments.list>[number];

/**
 * The web preview comments drawer on the phone ("Preview comments" in the chat
 * ⋯ menu): the chat's annotations grouped by page, as the web's "All comments"
 * (a phone chat has no preview page beside it), switched Open / Resolved with
 * the web counts. Each card shows the author, the element, the note, Eva's
 * reply, its thread ("N replies", or Reply, which closes the sheet and opens
 * the chat's thread screen), and Resolve or Reopen
 * (`previewComments.setResolved`); View in chat closes the sheet, loads
 * older history down to the message when it is not loaded yet (`onReach`),
 * scrolls it to the middle and flashes it (`onShown`), as a tapped quote does.
 * Render it inside `Conversation`.
 */
export function PreviewCommentsSheet({
  open,
  onOpenChange,
  comments,
  rowIndex,
  reaching,
  onReach,
  onShown,
  onOpenThread,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  comments: readonly PreviewComment[];
  rowIndex: (messageId: string) => number;
  reaching: boolean;
  onReach: (messageId: string) => void;
  onShown: (messageId: string) => void;
  onOpenThread: (rootId: string) => void;
}) {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const { scrollRef } = useConversation();
  const reduceMotion = useReducedMotion();
  const [jump, setJump] = useState<string | null>(null);
  const jumpRow = jump === null ? -1 : rowIndex(jump);
  if (jump !== null && jumpRow < 0 && !reaching) setJump(null);
  const resolvedCount = comments.filter(isPreviewCommentResolved).length;
  const shown = comments.filter((comment) => isPreviewCommentResolved(comment) === (status === "resolved"));
  const viewInChat = (messageId: Id<"messages">) => {
    onOpenChange(false);
    if (rowIndex(messageId) < 0) onReach(messageId);
    setJump(messageId);
  };
  // A ref callback, not an effect: the marker mounts in the commit where the
  // row is in the list, older history included, so the scroll finds it.
  const scrollToJump = (mounted: boolean) => {
    if (!mounted || jump === null || jumpRow < 0) return;
    scrollRef.current?.scrollToIndex?.({ index: jumpRow, animated: !reduceMotion, viewPosition: 0.5 });
    onShown(jump);
    setJump(null);
  };
  const openThread = (rootId: string) => {
    onOpenChange(false);
    onOpenThread(rootId);
  };
  return (
    <>
      {jump !== null && jumpRow >= 0 ? (
        <View key={jump} ref={(node) => scrollToJump(node !== null)} pointerEvents="none" style={{ position: "absolute", width: 0, height: 0 }} />
      ) : null}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="gap-3 px-3">
          <SheetHeader>
            <SheetTitle>{PREVIEW_COMMENTS_COPY.title}</SheetTitle>
          </SheetHeader>
          <SegmentedTabs
            value={status}
            options={[
              { value: "open", label: `Open (${comments.length - resolvedCount})` },
              { value: "resolved", label: `Resolved (${resolvedCount})` },
            ]}
            onChange={setStatus}
          />
          <SheetBody>
            {shown.length === 0 ? (
              <EmptyLine text={status === "resolved" ? PREVIEW_COMMENTS_COPY.noResolved : PREVIEW_COMMENTS_COPY.noOpen} />
            ) : (
              <View className="gap-3 pb-2">
                {groupPreviewCommentsByPage(shown).map((group) => (
                  <View key={group.pagePath} className="gap-2">
                    <PagePath path={group.pagePath} />
                    {group.comments.map((comment) => (
                      <CommentCard key={comment.id} comment={comment} onViewInChat={viewInChat} onOpenThread={openThread} />
                    ))}
                  </View>
                ))}
              </View>
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}

function EmptyLine({ text }: { text: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <Text className="px-3 py-6 text-center text-sm" style={{ color: muted }}>
      {text}
    </Text>
  );
}

function PagePath({ path }: { path: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <Text numberOfLines={1} className="px-0.5 text-xs" style={{ color: muted, fontFamily: "monospace" }}>
      {path}
    </Text>
  );
}

function CommentCard({
  comment,
  onViewInChat,
  onOpenThread,
}: {
  comment: PreviewComment;
  onViewInChat: (messageId: Id<"messages">) => void;
  onOpenThread: (rootId: string) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const setResolved = useMutation(api.previewComments.setResolved);
  const resolved = comment.kind === "message" ? comment.resolved : undefined;
  const toggle = () => {
    if (comment.kind !== "message") return;
    setResolved({ id: comment.id, resolved: !resolved }).catch(() =>
      toast.error(resolved ? PREVIEW_COMMENTS_COPY.reopenFailed : PREVIEW_COMMENTS_COPY.resolveFailed, { id: "preview-comment-resolve" }),
    );
  };
  return (
    <View className="gap-2 rounded-xl p-2.5" style={{ backgroundColor: theme.card, opacity: resolved ? 0.7 : 1 }}>
      <View className="flex-row items-center gap-1.5">
        <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
          {comment.author}
        </Text>
        <View className="min-w-0 shrink rounded-md border px-1.5 py-0.5" style={{ borderColor: theme.border, backgroundColor: theme.background }}>
          <Text numberOfLines={1} className="text-xs" style={{ color: theme.foreground, fontFamily: "monospace" }}>
            {comment.element}
          </Text>
        </View>
        <Text className="ml-auto text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
          {compactRelativeTime(comment.timestamp)}
        </Text>
      </View>
      <Text className="text-sm" style={{ color: theme.foreground }}>
        {comment.feedback}
      </Text>
      {comment.snapshotUrl ? (
        <Image
          source={{ uri: comment.snapshotUrl }}
          accessibilityLabel={PREVIEW_COMMENTS_COPY.snapshotAlt}
          resizeMode="cover"
          style={{ width: "100%", height: 128, borderRadius: 8, backgroundColor: theme.muted }}
        />
      ) : null}
      <CommentReply comment={comment} />
      {comment.kind === "message" && comment.replies > 0 ? (
        <ThreadSummary rootId={comment.id} replyCount={comment.replies} onPress={() => onOpenThread(comment.id)} />
      ) : null}
      {resolved ? (
        <Text className="text-xs" style={{ color: theme.mutedForeground }}>
          Resolved by {resolved.byName} · {compactRelativeTime(resolved.at)}
        </Text>
      ) : null}
      {comment.kind === "message" ? (
        <View className="flex-row items-center gap-1">
          {comment.replies === 0 ? (
            <Button
              size="sm"
              variant="ghost"
              fullWidth={false}
              leftIcon={<IconMessageReply size={14} color={theme.foreground} />}
              onPress={() => onOpenThread(comment.id)}
            >
              {PREVIEW_COMMENTS_COPY.reply}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            fullWidth={false}
            leftIcon={resolved ? <IconArrowBackUp size={14} color={theme.foreground} /> : <IconCheck size={14} color={theme.foreground} />}
            onPress={toggle}
          >
            {resolved ? PREVIEW_COMMENTS_COPY.reopen : PREVIEW_COMMENTS_COPY.resolve}
          </Button>
          <View className="flex-1" />
          <Button
            size="sm"
            variant="secondary"
            fullWidth={false}
            leftIcon={<IconArrowUpRight size={14} color={theme.foreground} />}
            onPress={() => onViewInChat(comment.id)}
          >
            {PREVIEW_COMMENTS_COPY.viewInChat}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function CommentReply({ comment }: { comment: PreviewComment }) {
  const theme = EVA_THEME[useScheme()];
  if (comment.kind === "queued") {
    return (
      <View className="rounded-md px-2 py-1.5" style={{ backgroundColor: theme.secondary }}>
        <Text className="text-xs" style={{ color: theme.warning }}>
          {PREVIEW_COMMENTS_COPY.queued}
        </Text>
      </View>
    );
  }
  const reply = comment.reply;
  if (!reply || reply.status === "stopped" || reply.status === "failed") return null;
  return (
    <View className="gap-0.5 rounded-md px-2 py-1.5" style={{ backgroundColor: theme.secondary }}>
      <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
        Eva
      </Text>
      <Text numberOfLines={3} className="text-xs" style={{ color: theme.mutedForeground }}>
        {reply.status === "working" ? PREVIEW_COMMENTS_COPY.working : reply.excerpt}
      </Text>
    </View>
  );
}
