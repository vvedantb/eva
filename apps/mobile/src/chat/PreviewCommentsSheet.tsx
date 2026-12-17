import { api, type Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { groupPreviewCommentsByPage, isPreviewCommentResolved, PREVIEW_COMMENTS_COPY } from "@eva/shared/previewComments";
import { IconArrowBackUp, IconArrowUpRight, IconCheck, IconChevronLeft, IconMessageReply, IconMessages } from "@tabler/icons-react-native";
import { PromptInput, useConversation } from "@vvedantb/native-ui/ai";
import { IconEva } from "@vvedantb/native-ui/brand";
import { Button, HeaderIconButton, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type ReactNode, useEffect, useState } from "react";
import { BackHandler, Image, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { MessageMarkdown } from "@/chat/MentionChip";
import { PreviewCommentMeta } from "@/chat/PreviewCommentMeta";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { StepButton } from "@/ui/StepButton";
import { useScheme } from "@/ui/theme";

type PreviewComment = FunctionReturnType<typeof api.previewComments.list>[number];
type PostedComment = Extract<PreviewComment, { kind: "message" }>;
type ThreadReply = FunctionReturnType<typeof api.previewComments.thread>[number];

/** The sheet shows the comment list, or one comment's thread pushed over it. */
type Screen = { kind: "list" } | { kind: "thread"; id: Id<"messages"> };

const THREAD_COPY = {
  title: "Replies",
  back: "Back to comments",
  previous: "Previous thread",
  next: "Next thread",
  viewReplies: (count: number) => `View replies (${count})`,
  replyFailed: "Couldn't post the reply",
};

/**
 * The web preview comments drawer on the phone ("Preview comments" in the chat
 * ⋯ menu): the chat's top-level annotations grouped by page, as the web's "All
 * comments" (a phone chat has no preview page beside it), switched Open /
 * Resolved with the web counts. Each card shows the author, the element, the
 * note, Eva's reply, "View replies (N)" or Reply, Resolve or Reopen
 * (`previewComments.setResolved`) and View in chat. View in chat closes the
 * sheet, loads older history down to the message when it is not loaded yet
 * (`onReach`), scrolls it to the middle and flashes it (`onShown`), as a tapped
 * quote does. View replies and Reply push the comment's thread inside the sheet
 * (`CommentThread`); Back, or Android back, returns to the list. The sheet
 * opens on the list each time. Render it inside `Conversation`.
 */
export function PreviewCommentsSheet({
  open,
  onOpenChange,
  comments,
  rowIndex,
  reaching,
  onReach,
  onShown,
  onOpenPage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  comments: readonly PreviewComment[];
  rowIndex: (messageId: string) => number;
  reaching: boolean;
  onReach: (messageId: string) => void;
  onShown: (messageId: string) => void;
  /** Opens the chat's preview at a page; undefined when the chat has no preview. */
  onOpenPage: ((pagePath: string) => void) | undefined;
}) {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [screen, setScreen] = useState<Screen>({ kind: "list" });
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) setScreen({ kind: "list" });
  }
  const { scrollRef } = useConversation();
  const reduceMotion = useReducedMotion();
  const [jump, setJump] = useState<string | null>(null);
  const jumpRow = jump === null ? -1 : rowIndex(jump);
  if (jump !== null && jumpRow < 0 && !reaching) setJump(null);
  const resolvedCount = comments.filter(isPreviewCommentResolved).length;
  const shown = comments.filter((comment) => isPreviewCommentResolved(comment) === (status === "resolved"));
  const groups = groupPreviewCommentsByPage(shown);
  const threads = groups.flatMap((group) => group.comments.filter((comment): comment is PostedComment => comment.kind === "message"));
  const threadComment =
    screen.kind === "thread"
      ? comments.find((comment): comment is PostedComment => comment.kind === "message" && comment.id === screen.id)
      : undefined;
  const viewInChat = (messageId: Id<"messages">) => {
    onOpenChange(false);
    if (rowIndex(messageId) < 0) onReach(messageId);
    setJump(messageId);
  };
  const scrollToJump = (mounted: boolean) => {
    if (!mounted || jump === null || jumpRow < 0) return;
    scrollRef.current?.scrollToIndex?.({ index: jumpRow, animated: !reduceMotion, viewPosition: 0.5 });
    onShown(jump);
    setJump(null);
  };
  const openThread = (id: Id<"messages">) => setScreen({ kind: "thread", id });
  const backToList = () => setScreen({ kind: "list" });
  return (
    <>
      {jump !== null && jumpRow >= 0 ? (
        <View key={jump} ref={(node) => scrollToJump(node !== null)} pointerEvents="none" style={{ position: "absolute", width: 0, height: 0 }} />
      ) : null}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="gap-3 px-3">
          {threadComment ? (
            <CommentThread
              key={threadComment.id}
              comment={threadComment}
              threads={threads}
              onBack={backToList}
              onStep={openThread}
              onOpenPage={onOpenPage}
            />
          ) : (
            <>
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
                    {groups.map((group) => (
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
            </>
          )}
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
  onOpenThread: (id: Id<"messages">) => void;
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
      {resolved ? (
        <Text className="text-xs" style={{ color: theme.mutedForeground }}>
          Resolved by {resolved.byName} · {compactRelativeTime(resolved.at)}
        </Text>
      ) : null}
      {comment.kind === "message" ? (
        <View className="flex-row items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            fullWidth={false}
            leftIcon={
              comment.replies > 0 ? <IconMessages size={14} color={theme.foreground} /> : <IconMessageReply size={14} color={theme.foreground} />
            }
            onPress={() => onOpenThread(comment.id)}
          >
            {comment.replies > 0 ? THREAD_COPY.viewReplies(comment.replies) : PREVIEW_COMMENTS_COPY.reply}
          </Button>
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

/**
 * One comment's thread, pushed inside the sheet: a header with Back and the
 * previous / next thread in the list, the comment (author, element, note with
 * mention chips, then `PreviewCommentMeta`: page and element chips, the page
 * one opening the preview there, and the snapshot), its replies
 * (`previewComments.thread`), and a reply box at the bottom of the sheet, which
 * the sheet keeps above the keyboard. A reply goes into the comment's chat
 * reply thread (`previewComments.reply`), so a typed "@Eva" wakes Eva there.
 * Android back returns to the list. Keyed by comment, so stepping clears the draft.
 */
function CommentThread({
  comment,
  threads,
  onBack,
  onStep,
  onOpenPage,
}: {
  comment: PostedComment;
  threads: readonly PostedComment[];
  onBack: () => void;
  onStep: (id: Id<"messages">) => void;
  onOpenPage: ((pagePath: string) => void) | undefined;
}) {
  const theme = EVA_THEME[useScheme()];
  const replies = useQuery(api.previewComments.thread, { id: comment.id });
  const reply = useMutation(api.previewComments.reply);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  const index = threads.findIndex((entry) => entry.id === comment.id);
  const previous = index > 0 ? threads[index - 1] : undefined;
  const next = index >= 0 ? threads[index + 1] : undefined;
  const send = (text: string) => {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    reply({ id: comment.id, content })
      .then(() => setDraft(""))
      .catch(() => toast.error(THREAD_COPY.replyFailed, { id: "preview-comment-reply" }))
      .finally(() => setSending(false));
  };

  return (
    <>
      <SheetHeader className="flex-row items-center gap-1">
        <HeaderIconButton label={THREAD_COPY.back} onPress={onBack}>
          <IconChevronLeft size={20} color={theme.foreground} />
        </HeaderIconButton>
        <SheetTitle className="min-w-0 flex-1">{THREAD_COPY.title}</SheetTitle>
        {threads.length > 1 && index >= 0 ? (
          <View className="flex-row items-center">
            <StepButton direction="previous" label={THREAD_COPY.previous} disabled={!previous} onPress={() => previous && onStep(previous.id)} />
            <Text className="text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
              {`${index + 1} of ${threads.length}`}
            </Text>
            <StepButton direction="next" label={THREAD_COPY.next} disabled={!next} onPress={() => next && onStep(next.id)} />
          </View>
        ) : null}
      </SheetHeader>
      <SheetBody>
        <View className="gap-4 pb-2">
          <View className="gap-2">
            <PostHeader avatar={<InitialsAvatar user={{ fullName: comment.author }} size={24} />} author={comment.author} at={comment.timestamp} />
            <MessageMarkdown content={comment.feedback} />
            <PreviewCommentMeta
              comment={{ text: comment.feedback, pagePath: comment.pagePath, element: comment.element }}
              images={comment.snapshotUrl ? [{ url: comment.snapshotUrl, contentType: "image/png" }] : []}
              onOpenPage={onOpenPage}
            />
          </View>
          {(replies ?? []).map((entry) => (
            <ThreadReplyRow key={entry.id} reply={entry} />
          ))}
        </View>
      </SheetBody>
      <PromptInput
        layout="inline"
        shape="pill"
        disabled={sending}
        status={sending ? "submitted" : "ready"}
        value={draft}
        onChangeText={setDraft}
        onSubmit={send}
        placeholder={PREVIEW_COMMENTS_COPY.replyPlaceholder}
      />
    </>
  );
}

function PostHeader({ avatar, author, at }: { avatar: ReactNode; author: string; at: number }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-center gap-2">
      {avatar}
      <Text numberOfLines={1} className="min-w-0 shrink font-instrument-sans-medium text-sm" style={{ color: theme.foreground }}>
        {author}
      </Text>
      <Text className="text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
        {compactRelativeTime(at)}
      </Text>
    </View>
  );
}

function ThreadReplyRow({ reply }: { reply: ThreadReply }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="gap-1">
      <PostHeader
        avatar={
          reply.eva ? (
            <View className="size-6 items-center justify-center">
              <IconEva title="Eva" size={16} />
            </View>
          ) : (
            <InitialsAvatar user={{ fullName: reply.author }} size={24} />
          )
        }
        author={reply.author}
        at={reply.timestamp}
      />
      <View className="pl-8">
        {reply.working ? (
          <Text className="text-sm" style={{ color: theme.mutedForeground }}>
            {PREVIEW_COMMENTS_COPY.working}
          </Text>
        ) : (
          <MessageMarkdown content={reply.text} />
        )}
      </View>
    </View>
  );
}
