import { AVE_COPY } from "@eva/shared/ave";
import { BUBBLE_CHAT_NAME, isSystemSentMessage, QUEUE_PANEL_LABEL, systemMessageLabel, systemMessageSender } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronDown, IconPlayerStop, IconPlus } from "@tabler/icons-react-native";
import {
  Conversation,
  ConversationDock,
  ConversationEmptyState,
  ConversationList,
  ConversationScrollButton,
  Message,
  MessageContent,
  PromptInput,
  PromptInputButton,
} from "@vvedantb/native-ui/ai";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { CenteredSpinner, HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { useIsFocused } from "expo-router";
import { Text, View } from "react-native";
import { AveMark } from "@/ave/AveMark";
import { SentMessageLine } from "@/chat/SystemMessageLine";
import { useMarkAveRead } from "@/ave/aveUnread";
import { useAveChat, type AveMessage } from "@/ave/useAveChat";
import { AssistantMessage } from "@/chat/AssistantMessage";
import { UserMessageText } from "@/chat/MentionChip";
import { MessageDetails } from "@/chat/MessageDetails";
import { SwipeDetailsProvider, SwipeDetailsRow } from "@/chat/SwipeDetailsRow";
import { AveReply, markdownFillsRow } from "@/chat/TeammateTurn";
import { TypingBubble } from "@/chat/TypingIndicator";
import { chatTypers } from "@eva/shared/typingPresence";
import { SystemAlertRow } from "@/chat/SystemAlertRow";
import { RoutedQuestionDock } from "@/routed/RoutedQuestionDock";
import { formatDuration } from "@eva/shared/duration";
import { chatCompletionContext, useInlineSuggestion } from "@eva/shared/inlineSuggestion";
import { useScheme } from "@/ui/theme";
import { FieldCompletion } from "@/chat/ComposerSuggestions";
import { useCompletionHint } from "@/chat/useCompletionHint";

export default function AveScreen() {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const chat = useAveChat();
  const completion = useInlineSuggestion(chat.draft, useCompletionHint(chatCompletionContext(undefined)));
  useMarkAveRead(useIsFocused());
  const newestFirst = [...chat.messages].reverse();
  return (
    <View className="flex-1">
      <RouterStackPageHeader
        title={AVE_COPY.title}
        fallbackHref="/"
        headerRight={
          <HeaderIconButton label={AVE_COPY.newChat} onPress={chat.reset}>
            <IconPlus size={20} color={theme.foreground} />
          </HeaderIconButton>
        }
      />
      <Conversation>
        <SwipeDetailsProvider>
        <ConversationList
          inverted
          data={newestFirst}
          keyExtractor={(message) => message._id}
          contentContainerClassName="px-0"
          ItemSeparatorComponent={MessageGap}
          ListEmptyComponent={
            chat.isLoading ? (
              <CenteredSpinner label="Loading messages" />
            ) : (
              <ConversationEmptyState
                icon={AveEmptyIcon}
                title={chat.isConfigured ? AVE_COPY.emptyTitle : AVE_COPY.notSetUpTitle}
                description={chat.isConfigured ? AVE_COPY.emptyDescription : AVE_COPY.notSetUpDescription}
              />
            )
          }
          ListHeaderComponent={
            chat.isExecuting && chat.liveReplyId === undefined ? (
              <View className={`pt-3 ${INSET}`}>
                <TypingBubble typers={chatTypers([], BUBBLE_CHAT_NAME.ave)} />
              </View>
            ) : undefined
          }
          renderItem={({ item }) => <AveRow message={item} live={item._id === chat.liveReplyId} />}
        />
        </SwipeDetailsProvider>
        <ConversationDock style={{ backgroundColor: theme.background }}>
          <RoutedQuestionDock />
          {chat.followUps.length > 0 ? (
            <View className="mx-3 mb-2 gap-1 rounded-2xl px-3 py-2" style={{ backgroundColor: theme.muted }}>
              <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.mutedForeground, fontWeight: "500" }}>
                {QUEUE_PANEL_LABEL}
              </Text>
              {chat.followUps.map((followUp) => (
                <Text key={followUp.id} numberOfLines={2} className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
                  {followUp.content}
                </Text>
              ))}
            </View>
          ) : null}
          <FieldCompletion completion={completion.suggestion} onUse={(rest) => chat.setDraft(`${chat.draft}${rest}`)} />
          <View className="px-3 pb-2">
            <PromptInput
              layout="inline"
              shape="pill"
              value={chat.draft}
              onChangeText={chat.setDraft}
              onSubmit={(prompt) => void chat.send(prompt).catch(() => undefined)}
              placeholder={AVE_COPY.placeholder}
              toolbar={
                chat.isExecuting ? (
                  <PromptInputButton variant="destructive" icon={IconPlayerStop} label="Stop Manager Ave" onPress={chat.cancel} />
                ) : null
              }
            />
          </View>
        </ConversationDock>
        <ConversationScrollButton label="Scroll to end" icon={IconChevronDown} showLabel insets={{ right: 10 }} />
      </Conversation>
    </View>
  );
}

function AveEmptyIcon() {
  return <AveMark size={40} />;
}

function AveRow({ message, live }: { message: AveMessage; live: boolean }) {
  if (message.isSystemAlert === true) {
    return (
      <SwipeDetailsRow className={INSET}>
        <SystemAlertRow content={message.content} errorDetail={message.errorDetail} timestamp={message.timestamp} />
      </SwipeDetailsRow>
    );
  }
  if (isSystemSentMessage(message)) {
    return (
      <SwipeDetailsRow className={INSET}>
        <SentMessageLine label={systemMessageLabel(message)} content={message.content} sender={systemMessageSender(message)} />
      </SwipeDetailsRow>
    );
  }
  const isUser = message.role === "user";
  return (
    <SwipeDetailsRow
      className={INSET}
      details={
        message.content.trim() !== "" ? <MessageDetails at={message.timestamp} finishedAt={isUser ? undefined : message.finishedAt} /> : null
      }
    >
      <Message from={message.role} className={isUser ? "gap-0.5" : "max-w-full gap-0.5"}>
        {isUser ? (
          <MessageContent bubble="tint" className={markdownFillsRow(message.content) ? "w-full" : undefined}>
            <UserMessageText content={message.content} />
          </MessageContent>
        ) : live ? (
          <TypingBubble typers={chatTypers([], BUBBLE_CHAT_NAME.ave)} />
        ) : (
          <AveReply>
            <AssistantMessage
              messageId={message._id}
              content={message.content}
              activityLog={message.activityLog}
              duration={message.finishedAt ? formatDuration(message.timestamp, message.finishedAt) : undefined}
              hideTrace
            />
          </AveReply>
        )}
      </Message>
    </SwipeDetailsRow>
  );
}

const INSET = "pl-[22px] pr-8";

function MessageGap() {
  return <View className="h-3" />;
}
