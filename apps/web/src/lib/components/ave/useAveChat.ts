import { useState } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useLocalStorage } from "usehooks-ts";
import { api, type Id } from "@eva/backend";
import { toast } from "@vvedantb/ui";
import {
  findStreamingTargetMessage,
  type ChatBodyMessage,
} from "@/lib/components/chat/chatBodyUtils";
import type { LocalChatDraft } from "@/lib/components/chat/ChatComposer";
import { tokenizedToEditable } from "@/lib/components/mentions";
import { splitAveFollowUps } from "@/lib/components/ave/aveFollowUps";
import { takePageSelection } from "@/lib/components/ave/pageSelection";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { browserTimeZone } from "@eva/shared/timeZone";

const DRAFT_STORAGE_KEY = "eva:ave-draft";

/**
 * Manager Ave's live thread: transcript, streaming turn, send and cancel.
 *
 * A sent message shows at once as a local row keyed by its `clientId`. The
 * server row carries the same `clientId`, so the local copy drops out the
 * moment the real one lands — and on failure, so the composer keeps the text
 * (a rejected `onSend` leaves PromptInput's draft in place).
 */
export function useAveChat() {
  const thread = useQuery(api.ave.getThread, {});
  const serverMessages = useQuery(api.ave.listMessages, {});
  const streaming = useQuery(api.ave.getStreaming, {});
  const sendMessage = useMutation(api.ave.send);
  const cancelRun = useMutation(api.ave.cancel);
  const [pendingSends, setPendingSends] = useState<ChatBodyMessage[]>([]);
  const [draft, setDraft] = useLocalStorage(DRAFT_STORAGE_KEY, "");

  const isExecuting = thread?.status === "running";

  const settled: ChatBodyMessage[] = serverMessages ?? [];
  const echoedClientIds = new Set(
    settled.flatMap((message) =>
      message.clientId === undefined ? [] : [message.clientId],
    ),
  );
  const withPending = [
    ...settled,
    ...pendingSends.filter(
      (message) =>
        message.clientId === undefined ||
        !echoedClientIds.has(message.clientId),
    ),
  ];

  const { transcript, followUps } = splitAveFollowUps(withPending, isExecuting);

  const lastMessage = transcript[transcript.length - 1];
  const workingPlaceholder: ChatBodyMessage = {
    _id: "ave-working",
    _creationTime: (lastMessage?._creationTime ?? 0) + 1,
    role: "assistant",
    content: "",
    timestamp: (lastMessage?.timestamp ?? 0) + 1,
  };
  const messages =
    isExecuting && findStreamingTargetMessage(transcript) === undefined
      ? [...transcript, workingPlaceholder]
      : transcript;

  const dropPending = (clientId: string) => {
    setPendingSends((current) =>
      current.filter((message) => message.clientId !== clientId),
    );
  };

  const send = async (
    content: string,
    attachmentStorageIds?: Id<"_storage">[],
  ) => {
    if (attachmentStorageIds !== undefined && attachmentStorageIds.length > 0) {
      toast.error("Manager Ave can't read attachments", {
        id: "ave-attachments",
        description: "Remove them and send the message as text.",
      });
      throw new Error("Manager Ave does not accept attachments");
    }
    const clientId = crypto.randomUUID();
    const now = Date.now();
    setPendingSends((current) => [
      ...current,
      {
        _id: `ave-pending-${clientId}`,
        _creationTime: now,
        role: "user",
        content,
        timestamp: now,
        clientId,
      },
    ]);
    try {
      await catchMutationError(
        sendMessage({
          content,
          clientId,
          pageContext: {
            path: `${window.location.pathname}${window.location.search}`,
            title: document.title,
            timeZone: browserTimeZone(),
            selection: takePageSelection(),
          },
        }),
        "Couldn't send to Manager Ave",
        "ave-send",
      );
    } catch (error) {
      dropPending(clientId);
      throw error;
    }
    dropPending(clientId);
  };

  const cancel = async () => {
    await catchMutationError(
      cancelRun({}),
      "Couldn't stop Manager Ave",
      "ave-cancel",
    );
  };

  const {
    displayText: draftDisplay,
    mentionMap: draftMentionMap,
    skillMap: draftSkillMap,
  } = tokenizedToEditable(draft);
  const localDraft: LocalChatDraft = {
    initialDisplay: draftDisplay,
    mentionMap: draftMentionMap,
    skillMap: draftSkillMap,
    onSave: setDraft,
  };

  return {
    conversationId: thread?._id ?? "ave",
    messages,
    followUps,
    isLoadingMessages: serverMessages === undefined,
    streamingActivity: streaming?.currentActivity,
    streamingContent: streaming?.currentContent,
    isExecuting,
    send,
    cancel,
    localDraft,
  };
}
