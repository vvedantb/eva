import { useNavigate } from "@tanstack/react-router";
import type { api } from "@eva/backend";
import { flatSessionRows, NEEDS_YOU_LABEL } from "@eva/shared";
import type { FunctionReturnType } from "convex/server";
import { AnimatePresence } from "motion/react";
import { cn } from "@vvedantb/ui";
import { SidebarSessionListRow } from "@/lib/components/sidebar/_components/SidebarSessionListRow";
import { SharedLayoutNav } from "@/lib/components/sidebar/SharedLayoutNav";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { SESSIONS_ROW_X } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import type { SessionSortOrder } from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];
type Row = { session: SessionListItem; repo: RepoWithLogo };

interface FlatListProps {
  entries: ReadonlyArray<{
    repo: RepoWithLogo;
    sessions: SessionListItem[] | undefined;
  }>;
  pathname: string;
  onNavigate?: () => void;
  onRenameRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  onMarkDoneRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  sessionSortOrder: SessionSortOrder;
}

/**
 * The global Sessions sidebar with no grouping (`flatSessionRows`): Needs you
 * on top while any session waits for an answer, then every other open
 * session across apps. Rows mix apps, so each starts with its app logo
 * unless it shows the question or working mark.
 */
export function GlobalSessionFlatList({
  entries,
  sessionSortOrder,
  ...rowProps
}: FlatListProps) {
  const { needsYou, rest } = flatSessionRows(entries, sessionSortOrder);
  if (needsYou.length === 0 && rest.length === 0) {
    return (
      <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
        No sessions
      </p>
    );
  }
  return (
    <>
      {needsYou.length > 0 ? (
        <div>
          <p
            className={cn(
              "py-1.5 text-xs font-medium text-muted-foreground",
              SESSIONS_ROW_X,
            )}
          >
            {NEEDS_YOU_LABEL}
          </p>
          <FlatRows {...rowProps} layoutId="global-sessions-needs-you" rows={needsYou} />
        </div>
      ) : null}
      <FlatRows {...rowProps} layoutId="global-sessions-flat" rows={rest} />
    </>
  );
}

function FlatRows({
  layoutId,
  rows,
  pathname,
  onNavigate,
  onRenameRequest,
  onMarkDoneRequest,
}: Omit<FlatListProps, "entries" | "sessionSortOrder"> & {
  layoutId: string;
  rows: Row[];
}) {
  const navigate = useNavigate();
  return (
    <SharedLayoutNav layoutId={layoutId} className="space-y-0.5">
      <AnimatePresence initial={false}>
        {rows.map(({ session, repo }) => (
          <SidebarSessionListRow
            key={session._id}
            session={session}
            repo={repo}
            pathname={pathname}
            listMode="active"
            onNavigate={onNavigate}
            onForkNavigate={(segment) => {
              navigate({ to: `${repoBasePaths(repo)[0]}/sessions/${segment}` });
              onNavigate?.();
            }}
            onRenameRequest={onRenameRequest}
            onMarkDoneRequest={onMarkDoneRequest}
            showApp
          />
        ))}
      </AnimatePresence>
    </SharedLayoutNav>
  );
}
