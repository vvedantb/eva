import { useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { ConfirmDialog } from "@vvedantb/ui";
import { api } from "@eva/backend";
import { catchMutationError } from "@/lib/utils/mutationToast";
import {
  BACKGROUND_AGENT_STOP_FAILED,
  backgroundAgentStopCopy,
} from "@eva/shared/backgroundAgents";
import type { ChatEntityRef } from "./sandboxChatSurface";

export type RequestAgentStop = (toolUseId: string, title?: string) => void;

export function useStopBackgroundAgent(entity: ChatEntityRef | undefined): {
  requestStop: RequestAgentStop;
  stopDialog: ReactNode;
} {
  const stopSessionAgent = useMutation(
    api.sessionWorkflow.requestStopBackgroundAgent,
  );
  const [target, setTarget] = useState<{
    toolUseId: string;
    title: string | undefined;
  } | null>(null);
  const [isStopping, setIsStopping] = useState(false);

  const stop = async (toolUseId: string) => {
    if (!entity) return;
    const request = stopSessionAgent({ chatId: entity.chatId, toolUseId });
    setIsStopping(true);
    try {
      await catchMutationError(
        request,
        BACKGROUND_AGENT_STOP_FAILED,
        "chat-bg-agent-stop",
      );
    } catch {
      setIsStopping(false);
      setTarget(null);
      return;
    }
    setIsStopping(false);
    setTarget(null);
  };

  const copy = backgroundAgentStopCopy(target?.title);
  const stopDialog = (
    <ConfirmDialog
      size="md"
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) setTarget(null);
      }}
      title={copy.title}
      description={copy.description}
      confirmLabel={copy.confirmLabel}
      variant="destructive"
      pending={isStopping}
      onConfirm={() => {
        if (target !== null) void stop(target.toolUseId);
      }}
    />
  );

  return {
    requestStop: (toolUseId, title) => setTarget({ toolUseId, title }),
    stopDialog,
  };
}
