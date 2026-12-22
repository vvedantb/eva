import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { api, type Doc, type SandboxOwner } from "@eva/backend";
import type { SessionChatSource } from "@/lib/components/chat/sandboxChatTurn";

export type OwnedSessionOwner = FunctionArgs<
  typeof api.sessions.getOwnedWithSeed
>["owner"];

type SandboxGitTarget = FunctionArgs<
  typeof api.sandbox.commitAndPushSandbox
>["target"];

export interface OwnedSandboxFields {
  sandboxId: string | undefined;
  status: Doc<"sessions">["status"] | undefined;
  sandboxError: string | undefined;
  devPort: number | undefined;
  devCommand: string | undefined;
  terminalPanes: Doc<"sessions">["terminalPanes"];
  agentBrowsingAt: number | undefined;
  sandboxGitSync: Doc<"sessions">["sandboxGitSync"];
  owner: SandboxOwner | undefined;
  gitTarget: SandboxGitTarget | undefined;
  sessionPending: boolean;
}

export function useOwnedSession(owner: OwnedSessionOwner) {
  const read = useQuery(api.sessions.getOwnedWithSeed, { owner });
  const owned = read === undefined ? undefined : (read?.session ?? null);
  const session = useQuery(
    api.sessions.get,
    owned ? { id: owned.sessionId } : "skip",
  );
  const ensureOwned = useMutation(api.sessions.ensureOwned);

  const chatId = owned?.chatId;
  const ensure = async () =>
    owned && chatId
      ? { sessionId: owned.sessionId, chatId }
      : await ensureOwned({ owner });
  const chatSource: SessionChatSource =
    chatId ?? (async () => (await ensure()).chatId);

  const sandboxOwner: SandboxOwner | undefined = owned
    ? { kind: "session", sessionId: owned.sessionId }
    : undefined;
  const sandbox: OwnedSandboxFields = {
    sandboxId: session?.sandboxId,
    status: session?.status,
    sandboxError: session?.sandboxError,
    devPort: session?.devPort,
    devCommand: session?.devCommand,
    terminalPanes: session?.terminalPanes,
    agentBrowsingAt: session?.agentBrowsingAt,
    sandboxGitSync: session?.sandboxGitSync,
    owner: sandboxOwner,
    gitTarget: sandboxOwner,
    sessionPending: owned === undefined,
  };

  return {
    owned,
    chatSeed: read?.chatSeed,
    session,
    ensure,
    chatSource,
    sandbox,
  };
}

export type OwnedSession = ReturnType<typeof useOwnedSession>;
