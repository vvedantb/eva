import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { Button } from "@vvedantb/ui";
import { IconAlertTriangle } from "@tabler/icons-react";
import { sandboxDisplayStatus } from "./sandboxStatusStyles";

export function useSessionSandboxError(
  sessionId: Id<"sessions">,
): string | undefined {
  const session = useQuery(api.sessions.get, { id: sessionId });
  if (!session) return undefined;
  if (sandboxDisplayStatus(session) !== "error") return undefined;
  return session.sandboxError;
}

export function SandboxErrorNotice({
  sandboxError,
  onRetry,
}: {
  sandboxError: string;
  onRetry: () => void;
}) {
  return (
    <div
      title={sandboxError}
      className="flex min-w-0 items-center gap-2 rounded-surface bg-destructive/10 px-2 py-1"
    >
      <IconAlertTriangle
        size={14}
        className="shrink-0 text-destructive"
        aria-hidden
      />
      <span className="shrink-0 text-xs font-medium text-foreground">
        {"Eva couldn't wake up"}
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {sandboxError}
      </span>
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
