import { api, type Id } from "@eva/backend";
import { EVA_MENTION_ITEM } from "@eva/shared";
import { previewCommentImages } from "@eva/shared/attachmentLabels";
import { useThreadReadState } from "@eva/shared/chatReadState";
import { useMessageReactions } from "@eva/shared/messageReactionMutations";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  isPreviewCommentCancel,
  PREVIEW_COMMENTS_COPY,
  previewCommentRequest,
  type PreviewCommentStatus,
  previewCommentStatus,
} from "@eva/shared/previewComments";
import { PromptInput } from "@vvedantb/native-ui/ai";
import { IconEva } from "@vvedantb/native-ui/brand";
import { Button, EmptyState, UserAvatar } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { IconArrowBackUp, IconArrowUpRight, IconMessages } from "@vvedantb/native-ui/icons";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { type ReactNode, useState } from "react";
import { Text, View } from "react-native";
import { AttachButton } from "@/chat/AttachButton";
import { AttachmentChips } from "@/chat/ComposerFooter";
import { NewDivider } from "@/chat/DayDivider";
import { QuestionCard } from "@/chat/InlineQuestion";
import { MessageMarkdown } from "@/chat/MentionChip";
import { MentionMenu } from "@/chat/MentionMenu";
import { MessageReactions } from "@/chat/MessageReactions";
import { PreviewCommentContent } from "@/chat/PreviewCommentContent";
import { CommentStatusLabel, PreviewCommentPage } from "@/chat/PreviewCommentMeta";
import { WorkingBubble } from "@/chat/TypingIndicator";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { useAttachments } from "@/chat/useAttachments";
import { PastedSecretsSheet } from "@/chat/PastedSecretsSheet";
import { useMentionComposer } from "@/chat/useMentionComposer";
import { useScheme } from "@/ui/theme";

type Thread = NonNullable<FunctionReturnType<typeof api.threads.posts>>;
type Post = Thread["posts"][number];
type PostedComment = Extract<Thread["root"], { kind: "preview" }>["comment"];
type AnswerTarget = FunctionArgs<typeof api.threads.answerQuestion>["target"];

const COPY = {
  gone: "This message is gone.",
  reactionFailed: "Couldn't save the reaction",
  replyFailed: "Couldn't post the reply",
  waitForUploads: "Wait for the attachments to upload",
};

/**
 * Every reply thread's posts on the phone: the root post, its replies, and
 * Eva's open question. The thread screen and the preview comments sheet both
 * render threads through this and `ThreadComposer`; each places them in its
 * own scroll view and footer, which native navigation and the bottom sheet
 * need to differ.
 */
export function ThreadPosts({
  rootId,
  active,
  onOpenPage,
  onView,
}: {
  rootId: string;
  active: boolean;
  onOpenPage?: ((pagePath: string) => void) | undefined;
  onView?: ((comment: PostedComment) => void) | undefined;
}) {
  const thread = useQuery(api.threads.posts, { rootId });
  const comment = thread?.root.kind === "preview" ? thread.root.comment : undefined;
  const { newSinceAt } = useThreadReadState({ rootId, active, evaUnread: comment?.unread ?? false });
  if (thread === undefined) return null;
  if (thread === null) return <EmptyState icon={IconMessages} title={COPY.gone} />;
  const firstNewId =
    newSinceAt === undefined ? undefined : thread.posts.find((post) => !post.mine && post.timestamp > newSinceAt)?.id;
  return (
    <View className="gap-4 pb-2">
      <RootPost thread={thread} onOpenPage={onOpenPage} onView={onView} />
      {thread.posts.map((post) => (
        <View key={post.id} className="gap-3">
          {post.id === firstNewId ? <NewDivider /> : null}
          <ReplyPost post={post} />
        </View>
      ))}
      <ThreadQuestion rootId={rootId} />
    </View>
  );
}

function PostHeader({ avatar, author, at, status }: { avatar: ReactNode; author: string; at: number; status?: PreviewCommentStatus | undefined }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-center gap-2">
      {avatar}
      <Text numberOfLines={1} className="min-w-0 shrink font-instrument-sans-medium text-sm" style={{ color: theme.foreground }}>
        {author}
      </Text>
      <Text className="text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
        {status ? <CommentStatusLabel status={status} /> : null}
        {compactRelativeTime(at)}
      </Text>
    </View>
  );
}

function Avatar({ post }: { post: Pick<Post, "eva" | "author" | "authorAccent"> }) {
  return post.eva ? (
    <View className="size-6 items-center justify-center">
      <IconEva title="Eva" size={16} />
    </View>
  ) : (
    <UserAvatar user={{ fullName: post.author, accentColor: post.authorAccent }} size={24} />
  );
}

function PostReactions({ post }: { post: Post }) {
  const me = useQuery(api.auth.me, {}) ?? undefined;
  const reactionsFor = useMessageReactions(me, () => toast.error(COPY.reactionFailed));
  return <MessageReactions reactions={reactionsFor(post.id, post.reactions)} className="mt-1" />;
}

function Attachments({ attachments }: { attachments: Post["attachments"] }) {
  if (attachments.length === 0) return null;
  return (
    <View className="mt-2 -mb-2">
      <UserAttachments attachments={attachments} />
    </View>
  );
}

function RootPost({
  thread,
  onOpenPage,
  onView,
}: {
  thread: Thread;
  onOpenPage: ((pagePath: string) => void) | undefined;
  onView: ((comment: PostedComment) => void) | undefined;
}) {
  const theme = EVA_THEME[useScheme()];
  if (thread.root.kind === "chat") {
    const { post } = thread.root;
    return (
      <View className="gap-2">
        <PostHeader avatar={<Avatar post={post} />} author={post.author} at={post.timestamp} />
        <MessageMarkdown content={post.text} />
        <Attachments attachments={post.attachments} />
        <PostReactions post={post} />
      </View>
    );
  }
  const { comment } = thread.root;
  return (
    <View className="gap-2">
      <PostHeader avatar={<UserAvatar user={{ fullName: comment.author, accentColor: comment.authorAccent }} size={24} />} author={comment.author} at={comment.timestamp} status={previewCommentStatus(comment)} />
      <PreviewCommentContent
        page={<PreviewCommentPage comment={comment} onOpenPage={onOpenPage} />}
        text={<MessageMarkdown content={comment.feedback} />}
        attachments={<Attachments attachments={previewCommentImages(comment.snapshotUrl, comment.attachments)} />}
      />
      {comment.resolved ? (
        <Text className="text-xs" style={{ color: theme.mutedForeground }}>
          Resolved by {comment.resolved.byName} · {compactRelativeTime(comment.resolved.at)}
        </Text>
      ) : null}
      {onView ? (
        <View className="flex-row justify-end">
          <ViewCommentButton onPress={() => onView(comment)} />
        </View>
      ) : null}
    </View>
  );
}

/** Reveals a preview comment in the preview; on its card and in its thread. */
export function ViewCommentButton({ onPress }: { onPress: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Button size="sm" variant="secondary" fullWidth={false} leftIcon={<IconArrowUpRight size={14} color={theme.foreground} />} onPress={onPress}>
      {PREVIEW_COMMENTS_COPY.view}
    </Button>
  );
}

function ReplyPost({ post }: { post: Post }) {
  return (
    <View className="gap-1">
      <PostHeader avatar={<Avatar post={post} />} author={post.author} at={post.timestamp} />
      <View className="pl-8">
        {post.working && post.text.trim() === "" ? (
          <WorkingBubble label={PREVIEW_COMMENTS_COPY.working} />
        ) : (
          <>
            <MessageMarkdown content={post.text} />
            <Attachments attachments={post.attachments} />
            <PostReactions post={post} />
          </>
        )}
      </View>
    </View>
  );
}

function ThreadQuestion({ rootId }: { rootId: string }) {
  const question = useQuery(api.threads.question, { rootId });
  const answerQuestion = useMutation(api.threads.answerQuestion);
  if (!question) return null;
  const asText: AnswerTarget = question.kind === "pinned" ? { kind: "pinned", askedAt: question.askedAt } : { kind: "reply" };
  return (
    <View className="pl-8">
      <QuestionCard
        questions={question.questions}
        onAnswer={async (answer) => {
          await answerQuestion({ rootId, target: asText, answer });
        }}
        {...(question.kind === "blocking"
          ? {
              onAnswerStructured: async (answers: Record<string, string>) => {
                await answerQuestion({ rootId, target: { kind: "blocking", toolUseId: question.toolUseId }, answer: JSON.stringify(answers) });
              },
            }
          : {})}
      />
    </View>
  );
}

/** A thread's reply box; send posts into the thread on the chat's model. */
export function ThreadComposer({ rootId, repoId }: { rootId: string; repoId: Id<"githubRepos"> | undefined }) {
  const theme = EVA_THEME[useScheme()];
  const thread = useQuery(api.threads.posts, { rootId });
  const request = thread?.root.kind === "preview" ? previewCommentRequest(thread.root.comment, thread.posts) : null;
  const reply = useMutation(api.threads.reply);
  const composer = useMentionComposer(repoId, undefined, undefined, [EVA_MENTION_ITEM], "", rootId);
  const [phase, setPhase] = useState<"editing" | "sending">("editing");
  const sending = phase === "sending";
  const attachments = useAttachments();
  const send = (text: string) => {
    const content = composer.tokenize(text).trim();
    if (!content || sending) return;
    if (attachments.uploading) {
      toast.error(COPY.waitForUploads);
      return;
    }
    setPhase("sending");
    reply({ rootId, content, attachments: attachments.storageIds, steer: isPreviewCommentCancel(content) })
      .then(() => {
        composer.setText("");
        attachments.clear();
      })
      .catch(() => toast.error(COPY.replyFailed, { id: "thread-reply" }))
      .finally(() => setPhase("editing"));
  };
  if (thread?.canReply === false) return null;
  return (
    <>
    {request && composer.text === "" ? (
      <View className="mb-2 flex-row">
        <Button
          size="sm"
          variant="secondary"
          fullWidth={false}
          leftIcon={<IconArrowBackUp size={14} color={theme.foreground} />}
          onPress={() => composer.restore(`@[${EVA_MENTION_ITEM.label}](${EVA_MENTION_ITEM.id}) ${request.text}`)}
        >
          {request.label}
        </Button>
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
    <PastedSecretsSheet held={composer.heldSecrets} />
    </>
  );
}
