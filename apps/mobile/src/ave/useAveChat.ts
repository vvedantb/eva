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
import { browserTimeZone } from "@eva/shared/timeZone";

export type AveMessage = Pick<
  FunctionReturnType<typeof api.ave.listMessages>[number],
  "role" | "content" | "timestamp" | "activityLog" | "finishedAt" | "userId" | "isSystemAlert" | "systemSender" | "errorDetail"
> & { _id: string; _creationTime: number; pendingId?: string };

const aveDraft = persistedStore<string>("aveDraft", "", jsonParser(z.string()));

export function useAveChat() {
  const thread = useQuery(api.ave.getThread, {});
  const serverMessages = useQuery(api.ave.listMessages, {});
  const sendMessage = useMutation(api.ave.send);
  const cancelRun = useMutation(api.ave.cancel);
  const resetChat = useMutation(api.ave.reset);
  const configured = useQuery(api.ave.isConfigured, {});
  const [pendingSends, setPendingSends] = useState<AveMessage[]>([]);
  const draft = aveDraft.useValue("");
  const isExecuting = thread?.status === "running";

  const settled: AveMessage[] = serverMessages ?? [];
  const withPending = [...settled, ...pendingSends];
  const { transcript, followUps } = splitAveFollowUps(withPending, isExecuting);
  const liveReplyId = isExecuting ? findStreamingTargetMessage(transcript)?._id : undefined;

  const dropPending = (pendingId: string) =>
    setPendingSends((current) => current.filter((message) => message.pendingId !== pendingId));

  const send = async (content: string) => {
    const pendingId = randomUUID();
    const now = Date.now();
    setPendingSends((current) => [
      ...current,
      { _id: `ave-pending-${pendingId}`, _creationTime: now, role: "user", content, timestamp: now, pendingId },
    ]);
    aveDraft.set("", "");
    try {
      await sendMessage({
        content,
        pageContext: {
          path: "/ave",
          title: AVE_COPY.title,
          timeZone: browserTimeZone(),
        },
      });
    } catch (error) {
      aveDraft.set("", content);
      toast.error(AVE_COPY.sendError, { id: "ave-send" });
      dropPending(pendingId);
      throw error;
    }
    dropPending(pendingId);
  };

  const reset = () => {
    resetChat({}).catch(() => toast.error(AVE_COPY.newChatError, { id: "ave-reset" }));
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
    isConfigured: configured !== false,
    liveReplyId,
    send,
    cancel,
    reset,
    draft,
    setDraft: (next: string) => aveDraft.set("", next),
  };
}
