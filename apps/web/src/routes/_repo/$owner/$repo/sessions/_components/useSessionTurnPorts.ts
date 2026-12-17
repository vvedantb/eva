import { api } from "@eva/backend";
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

/**
 * One session chat's send, bound to the chat. Sends go through `chats.send`,
 * as on the phone: the server decides whether the message runs now or waits
 * (a running turn, a free parallel-chat slot, a usage limit, Eva asleep), so
 * the composer never has to know the session-wide cap. A send the client
 * expects to start paints the user bubble and opens the turn at once; the
 * server's rows replace that paint when the mutation lands. In an owner's
 * chat that sends instantly (`@eva/shared/instantSend`), a send that would
 * queue paints the user bubble too, as does a send for teammates only, which
 * starts no turn. `accounts` labels the optimistic user
 * bubble's credential. A quick task's chat passes a resolver until its
 * session exists (`useTaskSession`). Every send carries the browser's time
 * zone, which a project keeps for its coordinator.
 */
export function useSessionTurnPorts(
  chat: SessionChatSource,
  accounts: ReadonlyArray<ModelAccount>,
  ownerKind: ChatOwnerKind,
): SandboxTurnPorts {
  const send = useMutation(api.chats.send);
  const postSendError = useMutation(api.sessions.postSendError);
  const instant = sendsInstantly(ownerKind);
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
