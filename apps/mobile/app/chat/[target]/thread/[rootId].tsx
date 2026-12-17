import { api, DEFAULT_AI_MODEL } from "@eva/backend";
import { formatDuration } from "@eva/shared/duration";
import { EVA_TEAMMATE_NAME, isPlainTextReply } from "@eva/shared/evaReply";
import {
  BUBBLE_CHAT_NAME,
  chatStreamingEntityId,
  EVA_MENTION_ITEM,
  findStreamingTargetMessage,
  hasMultiplePeople,
  messageAttachments,
  previewCommentAttachments,
  threadAnswerContent,
  type ResolvedMediaEntry,
  threadPendingQuestion,
} from "@eva/shared";
import { formatQuestionAnswers, parsePendingQuestion } from "@eva/shared/pendingQuestion";
import { findNewMessageIds, useThreadReadState } from "@eva/shared/chatReadState";
import { ChoiceQuestion, MessageContent, PromptInput } from "@vvedantb/native-ui/ai";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { CenteredSpinner, EmptyState, KeyboardAvoidingView } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { IconMessages } from "@tabler/icons-react-native";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chatTypers } from "@eva/shared/typingPresence";
import { AssistantMessage } from "@/chat/AssistantMessage";
import { TypingBubble } from "@/chat/TypingIndicator";
import { AttachButton } from "@/chat/AttachButton";
import { FloatingAttachmentChips } from "@/chat/ComposerFooter";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { useAttachments } from "@/chat/useAttachments";
import { MentionMenu } from "@/chat/MentionMenu";
import { UserMessageText } from "@/chat/MentionChip";
import {
  EvaReply,
  EvaSenderRow,
  EvaTeammateBubble,
  markdownFillsRow,
  TEAMMATE_FOOTER_INSET,
  TEAMMATE_SIDE,
  TeammateBubble,
  TeammateName,
} from "@/chat/TeammateTurn";
import { PreviewCommentPage } from "@/chat/PreviewCommentMeta";
import { chatPreviewOpener } from "@/chat/chatPreview";
import { previewCommentDisplay } from "@eva/shared/previewAnnotationDisplay";
import { useMentionComposer } from "@/chat/useMentionComposer";
import { NewDivider } from "@/chat/DayDivider";
import { MessageDetails } from "@/chat/MessageDetails";
import { SwipeDetailsProvider, SwipeDetailsRow } from "@/chat/SwipeDetailsRow";
import { ThreadFollowButton } from "@/chat/ThreadFollowButton";
import { useAppActive } from "@/ui/appState";

type ThreadMessage = NonNullable<FunctionReturnType<typeof api.messages.listReplies>>["root"] & {
  attachments?: ResolvedMediaEntry[];
  attachmentUrls?: Array<string | null>;
  annotationSnapshotUrl?: string;
};

/**
 * A reply thread in any chat, as the web `ReplyThreadView`:
 * the message on top, its replies below in the chat's bubbles, and a composer
 * (people, data and @Eva). Pushed from "N replies" or the hold menu's Reply.
 */
export default function ReplyThreadScreen() {
  const { target, rootId } = useLocalSearchParams<{ target: string; rootId: string }>();
  const insets = useSafeAreaInsets();
  const chat = useQuery(api.chats.get, { target });
  const thread = useQuery(api.messages.listReplies, { rootId });
  const me = useQuery(api.auth.me, {});
  const users = useQuery(api.users.listAll, {});
  const addReply = useMutation(api.sessionWorkflow.addReply);
  const answerBlocking = useMutation(api.pendingQuestions.answer);
  const parentId = chat?.parentId;
  const threadTurn = useQuery(api.messages.openThreadTurn, parentId ? { parentId } : "skip");
  const isTurnThread = threadTurn?.rootId === rootId;
  const blocking = useQuery(api.pendingQuestions.getActive, parentId && isTurnThread ? { entityId: parentId } : "skip");
  const streaming = useQuery(
    api.streaming.get,
    parentId && isTurnThread ? { entityId: chatStreamingEntityId(parentId) } : "skip",
  );
  const [answeredSaved, setAnsweredSaved] = useState<string | null>(null);
  const composer = useMentionComposer(chat?.repoId, undefined, undefined, [EVA_MENTION_ITEM]);
  const [sending, setSending] = useState(false);
  const attachments = useAttachments();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const { state: readState, newSinceAt } = useThreadReadState({ rootId, active: focused && appActive });

  const header = (
    <RouterStackPageHeader
      title="Replies"
      fallbackHref={{ pathname: "/chat/[target]", params: { target } }}
      headerRight={<ThreadFollowButton rootId={rootId} state={readState} />}
    />
  );
  if (thread === undefined || chat === undefined || users === undefined) {
    return (
      <View className="flex-1">
        {header}
        <CenteredSpinner label="Loading thread" />
      </View>
    );
  }
  if (thread === null || chat === null) {
    return (
      <View className="flex-1">
        {header}
        <EmptyState icon={IconMessages} title="This message is gone." />
      </View>
    );
  }

  const liveId = findStreamingTargetMessage(thread.replies)?._id;
  const firstNewId = findNewMessageIds(thread.replies, newSinceAt, me ?? undefined)[0];
  const streamingEntityId = chat.parentId ? chatStreamingEntityId(chat.parentId) : undefined;

  const blockingQuestions = blocking ? parsePendingQuestion(blocking.payload) : null;
  const savedRaw = threadPendingQuestion({
    isTurnThread,
    streamingQuestion: streaming?.pendingQuestion,
    replies: thread.replies,
  });
  const savedQuestions = savedRaw !== undefined && savedRaw !== answeredSaved ? parsePendingQuestion(savedRaw) : null;

  const send = (text: string) => {
    const content = composer.tokenize(text).trim();
    if (!content || sending) return;
    if (attachments.uploading) {
      toast.error("Wait for the attachments to upload");
      return;
    }
    setSending(true);
    addReply({ rootId, content, model: chat.model ?? DEFAULT_AI_MODEL, attachmentStorageIds: attachments.storageIds })
      .then(() => {
        composer.setText("");
        attachments.clear();
      })
      .catch(() => toast.error("Couldn't post the reply"))
      .finally(() => setSending(false));
  };

  const multiplePeople = hasMultiplePeople([thread.root, ...thread.replies]);
  const openPreviewPage = chatPreviewOpener(chat);
  const replyBubble = (message: ThreadMessage) => {
    if (message.role === "assistant") {
      const typing = message._id === liveId && streamingEntityId !== undefined;
      const reply = (
        <AssistantMessage
          messageId={message._id}
          content={message.content}
          activityLog={message.activityLog}
          duration={message.finishedAt ? formatDuration(message.timestamp, message.finishedAt) : undefined}
          hideTrace
        />
      );
      if (!typing && isPlainTextReply({ content: message.content, activityLog: message.activityLog, errorType: message.errorType })) {
        return (
          <View className="gap-0.5" style={TEAMMATE_SIDE}>
            <TeammateName name={EVA_TEAMMATE_NAME} />
            <EvaTeammateBubble joinsNext={false} fill={markdownFillsRow(message.content)}>
              {reply}
            </EvaTeammateBubble>
          </View>
        );
      }
      return (
        <View className="gap-1">
          {multiplePeople && !typing ? <EvaSenderRow /> : null}
          {typing ? (
            <TypingBubble typers={chatTypers([], BUBBLE_CHAT_NAME.coordinator)} />
          ) : (
            <EvaReply fit={!markdownFillsRow(message.content)}>{reply}</EvaReply>
          )}
        </View>
      );
    }
    const mine = message.userId !== undefined && message.userId === me;
    const comment = previewCommentDisplay(message);
    const meta = comment && previewCommentAttachments(message).length > 0 ? (
      <View className={`mt-1 max-w-full ${mine ? "items-end self-end" : TEAMMATE_FOOTER_INSET}`}>
        <UserAttachments attachments={previewCommentAttachments(message)} />
      </View>
    ) : null;
    const text = (
      <>
        {comment ? (
          <PreviewCommentPage pagePath={comment.pagePath} onOpenPage={openPreviewPage} />
        ) : (
          <UserAttachments attachments={messageAttachments(message)} />
        )}
        <UserMessageText content={comment?.text ?? message.content} />
      </>
    );
    if (mine) {
      return (
        <View className="self-end" style={{ maxWidth: "95%" }}>
          <MessageContent bubble="tint">{text}</MessageContent>
          {meta}
        </View>
      );
    }
    const sender = users?.find((user) => user._id === message.userId);
    return (
      <View style={TEAMMATE_SIDE}>
        {sender?.firstName ? <TeammateName name={sender.firstName} /> : null}
        <TeammateBubble sender={sender} joinsNext={false}>
          {text}
        </TeammateBubble>
        {meta}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }}>
      {header}
      <SwipeDetailsProvider>
        <ScrollView className="flex-1" contentContainerClassName="gap-3 px-4 py-3">
          {[thread.root, ...thread.replies].map((message) => (
            <SwipeDetailsRow
              key={message._id}
              className="gap-3"
              details={
                message.content.trim() !== "" ? (
                  <MessageDetails at={message.timestamp} finishedAt={message.role === "assistant" ? message.finishedAt : undefined} />
                ) : null
              }
            >
              {message._id === firstNewId ? <NewDivider /> : null}
              {replyBubble(message)}
            </SwipeDetailsRow>
          ))}
        </ScrollView>
      </SwipeDetailsProvider>
      {blocking && blockingQuestions ? (
        <View className="p-3" style={{ paddingBottom: insets.bottom + 12 }}>
          <ChoiceQuestion
            key={blocking.toolUseId}
            questions={blockingQuestions}
            buttonWeight="semibold"
            onSubmit={async (answers) => {
              if (!parentId) return;
              try {
                await answerBlocking({ entityId: parentId, toolUseId: blocking.toolUseId, answer: JSON.stringify(answers) });
              } catch {
                toast.error("Couldn't submit answer");
              }
            }}
          />
        </View>
      ) : savedRaw !== undefined && savedQuestions ? (
        <View className="p-3" style={{ paddingBottom: insets.bottom + 12 }}>
          <ChoiceQuestion
            key={savedRaw}
            questions={savedQuestions}
            buttonWeight="semibold"
            onSubmit={async (answers) => {
              setAnsweredSaved(savedRaw);
              try {
                await addReply({
                  rootId,
                  content: threadAnswerContent(formatQuestionAnswers(savedQuestions, answers)),
                  model: chat.model ?? DEFAULT_AI_MODEL,
                });
              } catch {
                setAnsweredSaved(null);
                toast.error("Couldn't send your answer");
              }
            }}
          />
        </View>
      ) : (
        <View className="px-3 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
          <FloatingAttachmentChips attachments={attachments} />
          <PromptInput
            layout="inline"
            shape="pill"
            disabled={sending}
            status={sending ? "submitted" : "ready"}
            value={composer.text}
            onChangeText={composer.setText}
            onSubmit={send}
            menu={composer.menu ? <MentionMenu menu={composer.menu} onPick={composer.pick} onDismiss={composer.dismiss} /> : null}
            placeholder="Reply…"
            onPasteImages={attachments.pasteFiles}
            leading={<AttachButton attachments={attachments} />}
          />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
