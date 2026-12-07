import { useNavigate } from "@tanstack/react-router";
import type { api } from "@eva/backend";
import { Spinner } from "@vvedantb/ui";
import type { FunctionReturnType } from "convex/server";
import { useFinishedSessions } from "@eva/shared/finishedSessions";
import { useLocalStorage } from "usehooks-ts";
import { RepoSectionGroup } from "@/lib/components/sidebar/_components/RepoSectionGroup";
import { SessionListShowMore } from "@/lib/components/sidebar/_components/SessionListShowMore";
import { SidebarSessionListRow } from "@/lib/components/sidebar/_components/SidebarSessionListRow";
import { SharedLayoutNav } from "@/lib/components/sidebar/SharedLayoutNav";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];

interface FinishedSessionsGroupProps {
  repos: readonly RepoWithLogo[];
  onlyMine: boolean;
  liveRows?: ReadonlyArray<{ session: SessionListItem; repo: RepoWithLogo }>;
  pathname: string;
  onNavigate?: () => void;
  onRenameRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  onArchiveRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
}

/**
 * The Sessions list's Finished group (Done and Cancelled): folded until
 * opened, then every app's finished sessions and quick tasks, newest first,
 * a page at a time (`useFinishedSessions`). Rows restore from their menu.
 */
export function FinishedSessionsGroup({
  repos,
  onlyMine,
  liveRows = [],
  pathname,
  onNavigate,
  onRenameRequest,
  onArchiveRequest,
}: FinishedSessionsGroupProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useLocalStorage("eva:sessions-finished-open:v1", false);
  const finished = useFinishedSessions(open ? onlyMine : null);
  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const pagedRows = finished.rows.flatMap((session) => {
    const repo = repoById.get(session.repoId);
    return repo ? [{ session, repo }] : [];
  });
  const forkNavigate = (repo: RepoWithLogo) => (segment: string) => {
    navigate({ to: `${repoBasePaths(repo)[0]}/sessions/${segment}` });
    onNavigate?.();
  };

  return (
    <RepoSectionGroup
      repos={[]}
      label="Finished"
      open={open}
      onOpenChange={setOpen}
    >
      <SharedLayoutNav layoutId="global-sessions-finished" className="space-y-0.5">
        {liveRows.map(({ session, repo }) => (
          <SidebarSessionListRow
            key={session._id}
            session={session}
            repo={repo}
            pathname={pathname}
            listMode="active"
            onNavigate={onNavigate}
            onForkNavigate={forkNavigate(repo)}
            onRenameRequest={onRenameRequest}
            onArchiveRequest={onArchiveRequest}
            showApp
          />
        ))}
        {pagedRows.map(({ session, repo }) => (
          <SidebarSessionListRow
            key={session._id}
            session={session}
            repo={repo}
            pathname={pathname}
            listMode="archived"
            onNavigate={onNavigate}
            onForkNavigate={forkNavigate(repo)}
            onRenameRequest={onRenameRequest}
            onArchiveRequest={onArchiveRequest}
            showApp
          />
        ))}
        {finished.status === "loading" || finished.status === "loadingMore" ? (
          <div className="flex items-center justify-center py-3">
            <Spinner size="sm" />
          </div>
        ) : null}
        {finished.status === "done" && pagedRows.length === 0 && liveRows.length === 0 ? (
          <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
            No finished sessions
          </p>
        ) : null}
        {finished.status === "canLoadMore" ? (
          <SessionListShowMore
            expanded={false}
            hiddenCount={0}
            onToggle={finished.loadMore}
          />
        ) : null}
      </SharedLayoutNav>
    </RepoSectionGroup>
  );
}
