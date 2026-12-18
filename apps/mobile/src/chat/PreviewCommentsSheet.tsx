import { api, type Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_MENTION_ITEM } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { previewCommentImages } from "@eva/shared/attachmentLabels";
import {
  groupPreviewCommentsByPage,
  isPreviewCommentResolved,
  PREVIEW_COMMENTS_COPY,
} from "@eva/shared/previewComments";
import { IconArrowBackUp, IconArrowDown, IconArrowUpRight, IconCheck, IconChevronLeft, IconMessageReply, IconMessages } from "@tabler/icons-react-native";
import { PromptInput } from "@vvedantb/native-ui/ai";
import { IconEva } from "@vvedantb/native-ui/brand";
import { Button, HeaderIconButton, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
// oxlint-disable-next-line no-restricted-imports -- CommentThread subscribes to Android back (BackHandler), an external event source.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { BackHandler, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, Text, useWindowDimensions, View } from "react-native";
import { AttachButton } from "@/chat/AttachButton";
import { AttachmentChips } from "@/chat/ComposerFooter";
import { MentionMenu } from "@/chat/MentionMenu";
import { useMentionComposer } from "@/chat/useMentionComposer";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { useAttachments } from "@/chat/useAttachments";
import { MessageMarkdown } from "@/chat/MentionChip";
import { WorkingBubble } from "@/chat/TypingIndicator";
import { PreviewCommentMeta } from "@/chat/PreviewCommentMeta";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { StepButton } from "@/ui/StepButton";
import { useScheme } from "@/ui/theme";

type PreviewComment = FunctionReturnType<typeof api.previewComments.list>[number];
type PostedComment = Extract<PreviewComment, { kind: "message" }>;
type ThreadReply = FunctionReturnType<typeof api.previewComments.thread>[number];

type SheetScreen = { kind: "list" } | { kind: "thread"; id: Id<"messages"> };

const SHEET_HEIGHT_SHARE = 0.85;

function useSheetBodyFillingTallSheet() {
  const { height } = useWindowDimensions();
  return { maxHeight: height, style: { flexGrow: 1 } };
}

/** Distance from the end of the thread, in points, past which the jump button shows. */
const JUMP_TO_END_AFTER = 80;

const THREAD_COPY = {
  jumpToEnd: "Scroll to latest reply",
  title: "Replies",
  back: "Back to comments",
  previous: "Previous thread",
  next: "Next thread",
  viewReplies: (count: number) => `View replies (${count})`,
  replyFailed: "Couldn't post the reply",
  waitForUploads: "Wait for the attachments to upload",
};

/**
 * The web preview comments drawer on the phone ("Preview comments" in the chat
 * ⋯ menu): the chat's top-level annotations grouped by page, as the web's "All
 * comments" (a phone chat has no preview page beside it), switched Open /
 * Resolved with the web counts. Each card shows the author's initials avatar
 * and name, the element (none when there is a screenshot), the note, its
 * screenshot and attachments (a tap opens the chat image viewer), Eva's reply, "View replies (N)" or Reply,
 * Resolve or Reopen (`previewComments.setResolved`) and View. View closes the
 * sheet and opens the preview at the page the comment was left on, where its
 * pin shows (`onOpenPage`). View replies and Reply push the comment's thread inside the sheet
 * (`CommentThread`): Back and previous / next thread, the comment with
 * `PreviewCommentMeta` (the page chip calls `onOpenPage`), its replies
 * (`previewComments.thread`) and a reply box the sheet keeps above the
 * keyboard, posting into the comment's chat reply thread
 * (`previewComments.reply`). Back, or Android back, returns to the list; the
 * sheet opens on the list each time.
 */
export function PreviewCommentsSheet({
  open,
  onOpenChange,
  comments,
  repoId,
  onOpenPage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  comments: readonly PreviewComment[];
  repoId: Id<"githubRepos">;
  onOpenPage: ((pagePath: string) => void) | undefined;
}) {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [screen, setScreen] = useState<SheetScreen>({ kind: "list" });
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) setScreen({ kind: "list" });
  }
  const resolvedCount = comments.filter(isPreviewCommentResolved).length;
  const shown = comments.filter((comment) => isPreviewCommentResolved(comment) === (status === "resolved"));
  const groups = groupPreviewCommentsByPage(shown);
  const threads = groups.flatMap((group) => group.comments.filter((comment): comment is PostedComment => comment.kind === "message"));
  const threadComment =
    screen.kind === "thread"
      ? comments.find((comment): comment is PostedComment => comment.kind === "message" && comment.id === screen.id)
      : undefined;
  const view =
    onOpenPage &&
    ((comment: PreviewComment) => {
      onOpenChange(false);
      onOpenPage(comment.pagePath);
    });
  const openThread = (id: Id<"messages">) => setScreen({ kind: "thread", id });
  const backToList = () => setScreen({ kind: "list" });
  const { height: windowHeight } = useWindowDimensions();
  const fillBody = useSheetBodyFillingTallSheet();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-3 px-3" style={{ height: windowHeight * SHEET_HEIGHT_SHARE }}>
        {threadComment ? (
          <CommentThread
            key={threadComment.id}
            comment={threadComment}
            threads={threads}
            repoId={repoId}
            onBack={backToList}
            onStep={openThread}
            onView={view}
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
            <SheetBody {...fillBody}>
              {shown.length === 0 ? (
                <EmptyLine text={status === "resolved" ? PREVIEW_COMMENTS_COPY.noResolved : PREVIEW_COMMENTS_COPY.noOpen} />
              ) : (
                <View className="gap-3 pb-2">
                  {groups.map((group) => (
                    <View key={group.pagePath} className="gap-2">
                      <PagePath path={group.pagePath} />
                      {group.comments.map((comment) => (
                        <CommentCard key={comment.id} comment={comment} onView={view} onOpenThread={openThread} />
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
  onView,
  onOpenThread,
}: {
  comment: PreviewComment;
  onView: ((comment: PreviewComment) => void) | undefined;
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
        <InitialsAvatar user={{ fullName: comment.author }} size={16} />
        <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
          {comment.author}
        </Text>
        <Text className="ml-auto text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
          {compactRelativeTime(comment.timestamp)}
        </Text>
      </View>
      <Text className="text-sm" style={{ color: theme.foreground }}>
        {comment.feedback}
      </Text>
      <View className="-mb-2">
        <UserAttachments attachments={previewCommentImages(comment.snapshotUrl, comment.attachments)} />
      </View>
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
          {onView ? (
            <ViewCommentButton comment={comment} onView={onView} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ViewCommentButton({ comment, onView }: { comment: PreviewComment; onView: (comment: PreviewComment) => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Button
      size="sm"
      variant="secondary"
      fullWidth={false}
      leftIcon={<IconArrowUpRight size={14} color={theme.foreground} />}
      onPress={() => onView(comment)}
    >
      {PREVIEW_COMMENTS_COPY.view}
    </Button>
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
      {reply.status === "working" ? (
        <WorkingBubble label={PREVIEW_COMMENTS_COPY.working} background={theme.background} />
      ) : (
        <Text numberOfLines={3} className="text-xs" style={{ color: theme.mutedForeground }}>
          {reply.excerpt}
        </Text>
      )}
    </View>
  );
}

function CommentThread({
  comment,
  threads,
  repoId,
  onBack,
  onStep,
  onView,
  onOpenPage,
}: {
  comment: PostedComment;
  threads: readonly PostedComment[];
  repoId: Id<"githubRepos">;
  onBack: () => void;
  onStep: (id: Id<"messages">) => void;
  onView: ((comment: PreviewComment) => void) | undefined;
  onOpenPage: ((pagePath: string) => void) | undefined;
}) {
  const theme = EVA_THEME[useScheme()];
  const replies = useQuery(api.previewComments.thread, { id: comment.id });
  const reply = useMutation(api.previewComments.reply);
  const composer = useMentionComposer(repoId, undefined, undefined, [EVA_MENTION_ITEM]);
  const [phase, setPhase] = useState<"editing" | "sending">("editing");
  const sending = phase === "sending";
  const attachments = useAttachments();
  const fillBody = useSheetBodyFillingTallSheet();
  const scroller = useRef<{ scrollToEnd: (options: { animated: boolean }) => void }>(null);
  // `SheetBody` types no `ref`, but it spreads its props onto the sheet's scroll view, which takes one.
  const scrollerRef = { ref: scroller };
  const [scrolledUp, setScrolledUp] = useState(false);
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    setScrolledUp(contentSize.height - layoutMeasurement.height - contentOffset.y > JUMP_TO_END_AFTER);
  };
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
    const content = composer.tokenize(text).trim();
    if (!content || sending) return;
    if (attachments.uploading) {
      toast.error(THREAD_COPY.waitForUploads);
      return;
    }
    setPhase("sending");
    reply({ id: comment.id, content, attachments: attachments.storageIds })
      .then(() => {
        composer.setText("");
        attachments.clear();
      })
      .catch(() => toast.error(THREAD_COPY.replyFailed, { id: "preview-comment-reply" }))
      .finally(() => setPhase("editing"));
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
      <SheetBody {...fillBody} {...scrollerRef} onScroll={onScroll}>
        <View className="gap-4 pb-2">
          <View className="gap-2">
            <PostHeader avatar={<InitialsAvatar user={{ fullName: comment.author }} size={24} />} author={comment.author} at={comment.timestamp} />
            <MessageMarkdown content={comment.feedback} />
            <PreviewCommentMeta
              comment={{
                text: comment.feedback,
                pagePath: comment.pagePath,
              }}
              images={previewCommentImages(comment.snapshotUrl, comment.attachments)}
              onOpenPage={onOpenPage}
            />
            {onView ? (
              <View className="flex-row justify-end">
                <ViewCommentButton comment={comment} onView={onView} />
              </View>
            ) : null}
          </View>
          {(replies ?? []).map((entry) => (
            <ThreadReplyRow key={entry.id} reply={entry} />
          ))}
        </View>
      </SheetBody>
      {scrolledUp ? (
        <View className="items-center py-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={THREAD_COPY.jumpToEnd}
            onPress={() => scroller.current?.scrollToEnd({ animated: true })}
            className="size-8 items-center justify-center rounded-full"
            style={{ backgroundColor: theme.secondary }}
          >
            <IconArrowDown size={16} color={theme.foreground} />
          </Pressable>
        </View>
      ) : null}
      <PromptInput
        layout="inline"
        shape="pill"
        disabled={sending}
        status={sending ? "submitted" : "ready"}
        value={composer.text}
        onChangeText={composer.setText}
        onSubmit={send}
        menu={composer.menu ? <MentionMenu menu={composer.menu} onPick={composer.pick} onDismiss={composer.dismiss} /> : null}
        placeholder={PREVIEW_COMMENTS_COPY.replyPlaceholder}
        onPasteImages={attachments.pasteFiles}
        leading={<AttachButton attachments={attachments} />}
        header={attachments.items.length > 0 ? <AttachmentChips attachments={attachments} /> : undefined}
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
          <WorkingBubble label={PREVIEW_COMMENTS_COPY.working} />
        ) : (
          <>
            <MessageMarkdown content={reply.text} />
            {reply.attachments.length > 0 ? (
              <View className="mt-2 -mb-2">
                <UserAttachments attachments={reply.attachments} />
              </View>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}
