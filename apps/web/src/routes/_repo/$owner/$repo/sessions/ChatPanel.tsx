import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api, type Doc } from "@eva/backend";
import { useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { toast } from "@vvedantb/ui";
import { proposedPlanForMessage } from "@eva/shared/proposedPlan";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { SandboxChatPanel } from "@/lib/components/chat/SandboxChatPanel";
import { newSessionSettings } from "@/lib/components/chat/sandboxChatBinding";
import { BackgroundProcessesChip } from "./_components/BackgroundProcessesChip";
import { SettledPrChip } from "./_components/SettledPrChip";
import { PublishRecoveryBanner } from "./_components/PublishRecoveryBanner";
import { ProposedPlanCard } from "./_components/ProposedPlanCard";
import { SessionChatFrame } from "./_components/SessionChatFrame";
import { useSessionPlanImplementation } from "./_components/useSessionPlanImplementation";
import { useSessionPlanDocument } from "./_components/useSessionPlanDocument";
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
 * read-only banner, proposed plans, fork, checkpoints, publish recovery and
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

  const proposedPlans = useHeldQuery(
    api.proposedPlans.listBySession,
    isRouteActive ? { sessionId } : "skip",
  );
  const { implementPlan, implementInNewSession } =
    useSessionPlanImplementation(binding);
  const {
    savePlan,
    saveAsDocument,
    saveAsDocumentLabel,
    isSaving,
    isSavingDoc,
  } = useSessionPlanDocument(sessionId);
  const capturedPlans = proposedPlans ?? [];

  return (
    <SandboxChatPanel
      binding={binding}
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
          <SettledPrChip session={session} />
          {hideBackgroundChips ? null : (
            <BackgroundProcessesChip
              sessionId={sessionId}
              isRouteActive={isRouteActive}
            />
          )}
        </>
      }
      afterMessage={(messageId, state) => {
        const plan = proposedPlanForMessage(capturedPlans, messageId);
        if (!plan) return null;
        const canImplement = plan.implementedAt === undefined;
        return (
          <ProposedPlanCard
            planMarkdown={plan.planMarkdown}
            implemented={plan.implementedAt !== undefined}
            onImplement={
              canImplement
                ? () => implementPlan(plan, state.handleSend)
                : undefined
            }
            onImplementInNewSession={
              canImplement
                ? () => void implementInNewSession(plan.planMarkdown, plan)
                : undefined
            }
            onSave={savePlan}
            onSaveAsDocument={saveAsDocument}
            saveAsDocumentLabel={saveAsDocumentLabel}
            isSaving={isSaving}
            isSavingDoc={isSavingDoc}
          />
        );
      }}
    />
  );
}
