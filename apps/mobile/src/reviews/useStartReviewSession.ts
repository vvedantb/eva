import { api, type Id } from "@eva/backend";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { chatHref } from "@/ui/screenTabs";

export function useStartReviewSession(repoId: Id<"githubRepos">): {
  start: (request: { title: string; message: string; baseBranch: string }, onStarted?: () => void) => void;
  starting: boolean;
} {
  const router = useRouter();
  const startSession = useMutation(api.chats.start);
  const [starting, setStarting] = useState(false);
  const start = (request: { title: string; message: string; baseBranch: string }, onStarted?: () => void) => {
    if (starting) return;
    setStarting(true);
    startSession({ repoId, title: request.title, prompt: request.message, baseBranch: request.baseBranch }).then(
      ({ sessionId }) => {
        setStarting(false);
        onStarted?.();
        router.push(chatHref(sessionId));
      },
      (cause: Error) => {
        setStarting(false);
        toast.error(cause.message || "Couldn't start a session");
      },
    );
  };
  return { start, starting };
}
