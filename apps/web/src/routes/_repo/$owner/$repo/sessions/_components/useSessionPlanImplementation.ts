import { api } from "@eva/backend";
import { toast } from "@vvedantb/ui";
import { useMutation } from "convex/react";
import { useNavigate } from "@tanstack/react-router";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import {
  buildPlanImplementationPrompt,
  buildPlanImplementationThreadTitle,
} from "@eva/shared/sessionPlan";
import {
  newSessionSettings,
  type SandboxChatBinding,
} from "@/lib/components/chat/sandboxChatBinding";

type PlanSend = (content: string) => void | Promise<void>;

/**
 * Implements the session plan in this chat, or in a new session that inherits
 * the chat's model, traits and account (`binding`).
 */
export function useSessionPlanImplementation(binding: SandboxChatBinding) {
  const { repo, basePath } = useRepo();
  const navigate = useNavigate();
  const createSession = useMutation(api.chats.start);
  const updatePlanContent = useMutation(api.sessions.updatePlanContent);

  const implementPlanContent = (markdown: string, send: PlanSend) => {
    void send(buildPlanImplementationPrompt(markdown));
  };

  const implementInNewSession = async (planMarkdown: string) => {
    const settings = newSessionSettings(binding);
    try {
      const { sessionId: nextSessionId, numId } = await createSession({
        repoId: repo._id,
        title: buildPlanImplementationThreadTitle(planMarkdown),
        prompt: buildPlanImplementationPrompt(planMarkdown),
        ...settings,
      });
      await updatePlanContent({
        id: nextSessionId,
        planContent: planMarkdown,
      });
      await navigate({
        to: toInternalRepoHref(`${basePath}/sessions/${numId}`),
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't start new session",
      );
    }
  };

  return {
    implementPlanContent,
    implementInNewSession,
  };
}
