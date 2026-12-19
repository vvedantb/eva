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
import { AVE_COPY } from "@eva/shared/ave";

const DRAFT_STORAGE_KEY = "eva:ave-draft";

export function useAveChat() {
  const thread = useQuery(api.ave.getThread, {});
  const serverMessages = useQuery(api.ave.listMessages, {});
  const streaming = useQuery(api.ave.getStreaming, {});
  const sendMessage = useMutation(api.ave.send);
  const cancelRun = useMutation(api.ave.cancel);
  const configured = useQuery(api.ave.isConfigured, {});
  const [pendingSends, setPendingSends] = useState<ChatBodyMessage[]>([]);
  const [draft, setDraft] = useLocalStorage(DRAFT_STORAGE_KEY, "");

  const isExecuting = thread?.status === "running";

  const settled: ChatBodyMessage[] = serverMessages ?? [];
  const withPending = [...settled, ...pendingSends];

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
      toast.error(AVE_COPY.attachmentsError, {
        id: "ave-attachments",
        description: AVE_COPY.attachmentsHint,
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
          pageContext: {
            path: `${window.location.pathname}${window.location.search}`,
            title: document.title,
            timeZone: browserTimeZone(),
            selection: takePageSelection(),
          },
        }),
        AVE_COPY.sendError,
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
      AVE_COPY.stopError,
      "ave-cancel",
    );
  };

  const { displayText: draftDisplay, tokenMap: draftTokenMap } =
    tokenizedToEditable(draft);
  const localDraft: LocalChatDraft = {
    initialDisplay: draftDisplay,
    tokenMap: draftTokenMap,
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
    isConfigured: configured !== false,
    send,
    cancel,
    localDraft,
  };
}
