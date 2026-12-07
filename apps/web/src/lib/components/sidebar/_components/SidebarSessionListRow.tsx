import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { SidebarSessionRow } from "@/lib/components/sidebar/SidebarSessionRow";
import { sessionRowMatchesPath } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import type { SessionListMode } from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];

interface SidebarSessionListRowProps {
  session: SessionListItem;
  repo: RepoWithLogo;
  pathname: string;
  listMode: SessionListMode;
  onNavigate?: () => void;
  onForkNavigate: (pathSegment: string) => void;
  onRenameRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  onArchiveRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  showApp?: boolean;
}

/**
 * One session in a global Sessions sidebar list. Parallel chats live only as
 * tabs inside the session, never as sidebar rows.
 */
export function SidebarSessionListRow({
  session,
  repo,
  pathname,
  listMode,
  onNavigate,
  onForkNavigate,
  onRenameRequest,
  onArchiveRequest,
  showApp = false,
}: SidebarSessionListRowProps) {
  const unarchiveSession = useMutation(api.sessions.unarchive);
  const isSessionOpen = sessionRowMatchesPath(repo, session, pathname);

  if (listMode === "archived") {
    return (
      <SidebarSessionRow
        session={session}
        isSelected={isSessionOpen}
        repo={repo}
        onNavigate={onNavigate}
        onForkNavigate={onForkNavigate}
        onUnarchive={async (s) => {
          try {
            await unarchiveSession({ id: s._id });
            mutationSuccess("Session restored", "session-unarchive");
          } catch {
            mutationError("Couldn't restore session", "session-unarchive");
          }
        }}
        app={showApp ? repo : undefined}
      />
    );
  }

  return (
    <SidebarSessionRow
      session={session}
      isSelected={isSessionOpen}
      repo={repo}
      onNavigate={onNavigate}
      onRename={async () => {}}
      onRenameRequest={(s) => onRenameRequest(s, repo)}
      onArchiveRequest={(s) => onArchiveRequest(s, repo)}
      onForkNavigate={onForkNavigate}
      app={showApp ? repo : undefined}
    />
  );
}
