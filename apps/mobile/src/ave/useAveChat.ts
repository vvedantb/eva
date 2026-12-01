import { api } from "@eva/backend";
import { AVE_COPY, splitAveFollowUps } from "@eva/shared/ave";
import { findStreamingTargetMessage } from "@eva/shared";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { z } from "zod";
import { jsonParser, persistedStore } from "@/storage/persistedStore";

/** One row of Manager Ave's transcript: a server row (`ave.listMessages`) or a just-sent local one. */
export type AveMessage = Pick<
  FunctionReturnType<typeof api.ave.listMessages>[number],
  "role" | "content" | "timestamp" | "clientId" | "activityLog" | "finishedAt" | "userId" | "isSystemAlert" | "orchestratorNotification" | "errorDetail"
> & { _id: string; _creationTime: number };

const aveDraft = persistedStore<string>("aveDraft", "", jsonParser(z.string()));

/**
 * Manager Ave's live thread, as the web `useAveChat`: the transcript, the
 * streaming turn, send and Stop. A sent message shows at once as a local row
 * keyed by its `clientId`; the server row carries the same id, so the local
 * copy drops out the moment the real one lands, and on a failure, so the
 * composer keeps the text. Messages typed while Ave works wait in the queue
 * panel (`splitAveFollowUps`). The draft is kept on the device.
 */
export function useAveChat() {
  const thread = useQuery(api.ave.getThread, {});
  const serverMessages = useQuery(api.ave.listMessages, {});
  const streaming = useQuery(api.ave.getStreaming, {});
  const sendMessage = useMutation(api.ave.send);
  const cancelRun = useMutation(api.ave.cancel);
  const [pendingSends, setPendingSends] = useState<AveMessage[]>([]);
  const draft = aveDraft.useValue("");
  const isExecuting = thread?.status === "running";

  const settled: AveMessage[] = serverMessages ?? [];
  const echoed = new Set(settled.flatMap((message) => (message.clientId === undefined ? [] : [message.clientId])));
  const withPending = [
    ...settled,
    ...pendingSends.filter((message) => message.clientId === undefined || !echoed.has(message.clientId)),
  ];
  const { transcript, followUps } = splitAveFollowUps(withPending, isExecuting);
  const liveReplyId = isExecuting ? findStreamingTargetMessage(transcript)?._id : undefined;

  const dropPending = (clientId: string) =>
    setPendingSends((current) => current.filter((message) => message.clientId !== clientId));

  const send = async (content: string) => {
    const clientId = randomUUID();
    const now = Date.now();
    setPendingSends((current) => [
      ...current,
      { _id: `ave-pending-${clientId}`, _creationTime: now, role: "user", content, timestamp: now, clientId },
    ]);
    aveDraft.set("", "");
    try {
      await sendMessage({
        content,
        clientId,
        pageContext: {
          path: "/ave",
          title: AVE_COPY.title,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      });
    } catch (error) {
      aveDraft.set("", content);
      toast.error(AVE_COPY.sendError, { id: "ave-send" });
      dropPending(clientId);
      throw error;
    }
    dropPending(clientId);
  };

  const cancel = () => {
    cancelRun({}).catch(() => toast.error(AVE_COPY.stopError, { id: "ave-cancel" }));
  };

  return {
    thread,
    messages: transcript,
    followUps,
    isLoading: serverMessages === undefined,
    isExecuting,
    liveReplyId,
    streamingContent: streaming?.currentContent ?? "",
    streamingActivity: streaming?.currentActivity,
    send,
    cancel,
    draft,
    setDraft: (next: string) => aveDraft.set("", next),
  };
}
