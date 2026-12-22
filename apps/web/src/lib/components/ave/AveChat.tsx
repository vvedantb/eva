import { IconAlertTriangle } from "@tabler/icons-react";
import { Button, ErrorBoundary } from "@vvedantb/ui";
import { AVE_COPY } from "@eva/shared/ave";
import { ChatBody } from "@/lib/components/chat/ChatBody";
import { useAveChat } from "@/lib/components/ave/useAveChat";
import { AVE_SURFACE_ATTR } from "@/lib/components/ave/pageSelection";
import { useMarkAveRead } from "@/lib/components/ave/aveUnread";
import {
  RoutedQuestionDock,
  type RoutedQuestionDockSize,
} from "@/lib/components/routed/RoutedQuestionDock";

export function AveChat({
  size = "popover",
  visible = true,
}: {
  size?: RoutedQuestionDockSize;
  visible?: boolean;
}) {
  return (
    <ErrorBoundary
      fallback={(retry) => (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <IconAlertTriangle className="size-8 text-muted-foreground/60" />
          <p className="text-sm font-medium">{AVE_COPY.loadError}</p>
          <Button size="sm" variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      )}
    >
      <AveChatBody size={size} visible={visible} />
    </ErrorBoundary>
  );
}

function AveChatBody({
  size,
  visible,
}: {
  size: RoutedQuestionDockSize;
  visible: boolean;
}) {
  const chat = useAveChat();
  useMarkAveRead(visible);

  return (
    <div {...AVE_SURFACE_ATTR} className="flex min-h-0 flex-1 flex-col">
      <ChatBody
        conversationId={chat.conversationId}
        messages={chat.messages}
        isLoadingMessages={chat.isLoadingMessages}
        hasOlderHistory={false}
        queuedMessages={[]}
        heldFollowUps={chat.followUps}
        streamingActivity={chat.streamingActivity}
        streamingContent={chat.streamingContent}
        isExecuting={chat.isExecuting}
        isInputDisabled={!chat.isConfigured}
        placeholder={AVE_COPY.placeholder}
        emptyStateTitle={
          chat.isConfigured ? AVE_COPY.emptyTitle : AVE_COPY.notSetUpTitle
        }
        emptyStateDescription={
          chat.isConfigured
            ? AVE_COPY.emptyDescription
            : AVE_COPY.notSetUpDescription
        }
        onSend={chat.send}
        onCancel={chat.cancel}
        localDraft={chat.localDraft}
        preInputContent={
          <ErrorBoundary>
            <RoutedQuestionDock size={size} />
          </ErrorBoundary>
        }
        hideJumpRail
        bubbleChat="ave"
      />
    </div>
  );
}
