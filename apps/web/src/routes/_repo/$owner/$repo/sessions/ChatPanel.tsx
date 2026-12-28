import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api, type Doc } from "@eva/backend";
import { useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { toast } from "@vvedantb/ui";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { DeletedChatBar } from "@/lib/components/chat/DeletedChatBar";
import { SandboxChatPanel } from "@/lib/components/chat/SandboxChatPanel";
import { PENDING_COMPOSER_PLACEHOLDER } from "@eva/shared/quickTaskSessionPage";
import { TaskPromptCard } from "@/lib/components/tasks/TaskPromptCard";
import { newSessionSettings } from "@/lib/components/chat/sandboxChatBinding";
import { AddToBoardChip } from "@/lib/components/chat/AddToBoardChip";
import { BackgroundProcessesChip } from "./_components/BackgroundProcessesChip";
import { MarkDoneChip } from "./_components/MarkDoneChip";
import { PublishRecoveryBanner } from "./_components/PublishRecoveryBanner";
import { SessionChatFrame } from "./_components/SessionChatFrame";
import { useSessionChatBinding } from "./_components/useSessionChatBinding";

interface ChatPanelProps {
  session: Doc<"sessions">;
  chat: Doc<"sessionChats">;
  sandboxStartupActivity?: string;
  isSandboxActive: boolean;
  isSandboxToggling: boolean;
  isSandboxStopping: boolean;
  onSandboxToggle: (action: "start" | "stop") => void;
  onOpenFile?: (path: string) => void;
  onOpenDocument?: (docId: string) => void;
  onThreadOpen: (rootId: string) => void;
  isRouteActive: boolean;
  isPending: boolean | undefined;
}

export function ChatPanel({
  session,
  chat,
  sandboxStartupActivity,
  isSandboxActive,
  isSandboxToggling,
  isSandboxStopping,
  onSandboxToggle,
  onOpenFile,
  onOpenDocument,
  onThreadOpen,
  isRouteActive,
  isPending,
}: ChatPanelProps) {
  const { repo, basePath } = useRepo();
  const sessionId = session._id;
  const navigate = useNavigate();
  const createSession = useMutation(api.chats.start);
  const hideBackgroundChips = useSimpleViewPart("backgroundChips");
  const binding = useSessionChatBinding({ session, chat, isRouteActive });

  const handleForkTranscript = async (input: {
    throughMessageId: string;
    title: string;
    prompt: string;
  }) => {
    const settings = newSessionSettings(binding);
    try {
      const { numId } = await createSession({
        repoId: repo._id,
        title: input.title,
        prompt: input.prompt,
        computerId: session.computerId,
        ...settings,
      });
      await navigate({
        to: toInternalRepoHref(`${basePath}/sessions/${numId}`),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Couldn't fork this chat";
      toast.error(message);
      throw error;
    }
  };

  return (
    <SandboxChatPanel
      binding={binding}
      isSandboxActive={isSandboxActive}
      isSandboxToggling={isSandboxToggling}
      isSandboxStopping={isSandboxStopping}
      sandboxStartupActivity={sandboxStartupActivity}
      onSandboxToggle={onSandboxToggle}
      isArchived={session.deletedAt !== undefined}
      archivedBar={<DeletedChatBar session={session} />}
      onOpenFile={onOpenFile}
      onOpenDocument={onOpenDocument}
      onThreadOpen={onThreadOpen}
      onForkTranscript={handleForkTranscript}
      emptyState={isPending === undefined ? <></> : undefined}
      placeholder={isPending ? PENDING_COMPOSER_PLACEHOLDER : undefined}
      transcriptTail={() =>
        isPending ? <TaskPromptCard taskId={sessionId} /> : undefined
      }
      frame={(body, state) => (
        <SessionChatFrame
          session={session}
          state={state}
          isSandboxActive={isSandboxActive}
          isSandboxToggling={isSandboxToggling}
          onSandboxToggle={onSandboxToggle}
          isPending={isPending}
        >
          {body}
        </SessionChatFrame>
      )}
      beforeBanner={(state) => (
        <PublishRecoveryBanner
          sessionId={sessionId}
          messages={state.messages ?? []}
          isSandboxActive={isSandboxActive}
        />
      )}
      statusChips={(state) => (
        <>
          <AddToBoardChip owner={{ kind: "session", id: sessionId }} work={session} />
          <MarkDoneChip session={session} isExecuting={state.isExecuting} />
          {hideBackgroundChips ? null : (
            <BackgroundProcessesChip
              sessionId={sessionId}
              isRouteActive={isRouteActive}
            />
          )}
        </>
      )}
    />
  );
}
