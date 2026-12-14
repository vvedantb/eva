import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api, type Doc } from "@eva/backend";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { toast } from "@vvedantb/ui";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { SandboxChatPanel } from "@/lib/components/chat/SandboxChatPanel";
import { newSessionSettings } from "@/lib/components/chat/sandboxChatBinding";
import { BackgroundProcessesChip } from "./_components/BackgroundProcessesChip";
import { SettledPrChip } from "./_components/SettledPrChip";
import { ReviewChip } from "./_components/ReviewChip";
import { SessionThreadSheet } from "./_components/SessionThreadSheet";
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
  onViewDiff?: (repoRelativePath?: string) => void;
  onOpenAgentsTab?: () => void;
  onOpenDocument?: (docId: string) => void;
  isRouteActive: boolean;
}

/**
 * A session's chat: the shared sandbox chat (`SandboxChatPanel`) on a
 * session binding, plus what only a session has — its header,
 * read-only banner, fork, checkpoints, publish recovery and
 * background processes.
 */
export function ChatPanel({
  session,
  chat,
  sandboxStartupActivity,
  isSandboxActive,
  isSandboxToggling,
  isSandboxStopping,
  onSandboxToggle,
  onOpenFile,
  onViewDiff,
  onOpenAgentsTab,
  onOpenDocument,
  isRouteActive,
}: ChatPanelProps) {
  const { repo, basePath } = useRepo();
  const sessionId = session._id;
  const navigate = useNavigate();
  const createSession = useMutation(api.chats.start);
  const hideBackgroundChips = useSimpleViewPart("backgroundChips");
  const binding = useSessionChatBinding({ session, chat, isRouteActive });
  const reviewComments =
    useQuery(api.auth.getExperimentalFlags, {})?.reviewComments === true;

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
    <>
      <SandboxChatPanel
        binding={binding}
        replyThreads={reviewComments}
        isSandboxActive={isSandboxActive}
        isSandboxToggling={isSandboxToggling}
        isSandboxStopping={isSandboxStopping}
        sandboxStartupActivity={sandboxStartupActivity}
        onSandboxToggle={onSandboxToggle}
        onOpenFile={onOpenFile}
        onViewDiff={onViewDiff}
        onOpenAgentsTab={onOpenAgentsTab}
        onOpenDocument={onOpenDocument}
        onForkTranscript={handleForkTranscript}
        turnCheckpoint={{ sessionId, repoId: repo._id }}
        frame={(body, state) => (
          <SessionChatFrame
            session={session}
            chatId={chat._id}
            state={state}
            isSandboxActive={isSandboxActive}
            isSandboxToggling={isSandboxToggling}
            onSandboxToggle={onSandboxToggle}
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
        statusChips={
          <>
            {reviewComments ? <ReviewChip session={session} /> : null}
            <SettledPrChip session={session} />
            {hideBackgroundChips ? null : (
              <BackgroundProcessesChip
                sessionId={sessionId}
                isRouteActive={isRouteActive}
              />
            )}
          </>
        }
      />
      {reviewComments ? (
        <SessionThreadSheet chatId={chat._id} model={binding.model} />
      ) : null}
    </>
  );
}
