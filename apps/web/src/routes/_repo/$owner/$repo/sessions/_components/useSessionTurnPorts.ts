import { api } from "@eva/backend";
import { useMessagingChat } from "@eva/shared/experimentalFlags";
import { sendsInstantly, type ChatOwnerKind } from "@eva/shared/instantSend";
import { browserTimeZone } from "@eva/shared/timeZone";
import type { ModelAccount } from "@vvedantb/ui";
import { useMutation } from "convex/react";
import {
  withSessionChat,
  type SandboxTurnPorts,
  type SessionChatSource,
} from "@/lib/components/chat/sandboxChatTurn";
import { insertSentTurnOptimistically } from "@/lib/components/chat/useChatSend";
import { openChatTurnOptimistically } from "@/lib/components/chat/useChatTurnOpen";

export function useSessionTurnPorts(
  chat: SessionChatSource,
  accounts: ReadonlyArray<ModelAccount>,
  ownerKind: ChatOwnerKind,
): SandboxTurnPorts {
  const send = useMutation(api.chats.send);
  const postSendError = useMutation(api.sessions.postSendError);
  const instant = sendsInstantly(ownerKind, useMessagingChat());
  return {
    send: (args, expected) =>
      withSessionChat(chat, (chatId) => {
        const sendToChat =
          expected === "start"
            ? send.withOptimisticUpdate((localStore) => {
                insertSentTurnOptimistically(
                  localStore,
                  chatId,
                  args,
                  accounts,
                  true,
                );
                openChatTurnOptimistically(localStore, chatId);
              })
            : instant || expected === "post"
              ? send.withOptimisticUpdate((localStore) =>
                  insertSentTurnOptimistically(
                    localStore,
                    chatId,
                    args,
                    accounts,
                    false,
                  ),
                )
              : send;
        return sendToChat({
          target: chatId,
          ...args,
          timeZone: browserTimeZone(),
        });
      }),
    postError: (content) =>
      withSessionChat(chat, (chatId) =>
        postSendError({ chatId, content }),
      ),
  };
}
