import { useEffect, useEffectEvent, type RefObject } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { AnimatePresence, m } from "motion/react";
import { api, type Id } from "@eva/backend";
import { askCards, askReply, type ChatAsk } from "@eva/shared/asks";
import { Button, tokenTransition } from "@vvedantb/ui";
import {
  ASK_REPLY_EVENT,
  askReplyRequest,
} from "@/lib/components/chat/composerFocusRequest";
import type { MentionTextareaHandle } from "@/lib/components/chat/MentionTextarea";
import { MentionAvatar } from "@/lib/components/notifications/MentionAvatar";
import { useDismissNotification } from "@/lib/components/notifications/useDismissNotification";
import { usePendingCitations } from "@/lib/contexts/PendingCitationsContext";
import { IS_EMBEDDED } from "@/lib/embed/embedded";

export interface ChatAsks {
  chatId: Id<"sessionChats">;
  onShow: (messageId: string) => void;
  onOpenThread: ((rootId: string) => void) | undefined;
}

/** What teammates wait on the user for in this chat. In the Inbox preview the footer has the buttons, so only Reply works here. */
export function ChatAsksPanel({
  chatId,
  onShow,
  onOpenThread,
  mentionRef,
}: ChatAsks & { mentionRef: RefObject<MentionTextareaHandle | null> }) {
  const asks = useQuery(api.asks.listForChat, { chatId }) ?? [];
  const citations = usePendingCitations();
  const dismiss = useDismissNotification();

  const reply = (ask: ChatAsk) => {
    if (ask.threadRootId) {
      onOpenThread?.(ask.threadRootId);
      return;
    }
    const { quote, mention } = askReply(ask);
    if (quote) citations?.add(quote);
    const editor = mentionRef.current;
    const mentioned =
      mention && editor?.getElement()?.textContent?.includes(`@${mention.label}`);
    if (mention && !mentioned) editor?.insertMention(mention);
    else editor?.focus();
  };

  const onReplyRequest = useEffectEvent((event: Event) => {
    const id = askReplyRequest(event);
    const ask = asks.find((candidate) => candidate._id === id);
    if (ask) reply(ask);
  });
  useEffect(() => {
    const listener = (event: Event) => onReplyRequest(event);
    window.addEventListener(ASK_REPLY_EVENT, listener);
    return () => window.removeEventListener(ASK_REPLY_EVENT, listener);
  }, []);

  const cards = IS_EMBEDDED ? [] : askCards(asks, citations?.items ?? []);
  return (
    <AnimatePresence initial={false}>
      {cards.length > 0 ? (
        <m.div
          key="chat-asks"
          data-testid="chat-asks"
          className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-t-surface bg-surface-secondary/50 px-2.5 py-2"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={tokenTransition.base}
        >
          {cards.map((ask) => (
            <AskCard
              key={ask._id}
              ask={ask}
              onShow={onShow}
              onReply={() => reply(ask)}
              onDismiss={() => dismiss(ask._id)}
            />
          ))}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}

function AskCard({
  ask,
  onShow,
  onReply,
  onDismiss,
}: {
  ask: ChatAsk;
  onShow: (messageId: string) => void;
  onReply: () => void;
  onDismiss: () => void;
}) {
  const messageId = ask.message?.messageId;
  return (
    <div className="flex shrink-0 items-center gap-2">
      <MentionAvatar userId={ask.askedBy} />
      {/* design-check-ignore-next-line — a full-width text row; Button would force control height and padding */}
      <button
        type="button"
        disabled={messageId === undefined}
        onClick={messageId ? () => onShow(messageId) : undefined}
        title={messageId ? "Show in conversation" : undefined}
        data-pii
        className="min-w-0 flex-1 truncate text-left text-xs text-muted-foreground transition-colors enabled:hover:text-foreground"
      >
        <span className="font-medium text-foreground">{ask.name}</span> {ask.text}
      </button>
      <Button type="button" size="xs" variant="outline" onClick={onReply}>
        Reply
      </Button>
      <Button
        type="button"
        size="xs"
        variant="ghost"
        className="text-muted-foreground"
        onClick={onDismiss}
      >
        Dismiss
      </Button>
    </div>
  );
}
