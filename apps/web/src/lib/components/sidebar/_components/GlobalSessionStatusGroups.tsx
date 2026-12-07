import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { api } from "@eva/backend";
import {
  SESSION_LIST_STATUS_LABELS,
  SESSION_LIST_STATUSES,
  sessionListStatus,
  type SessionListStatus,
} from "@eva/shared";
import type { FunctionReturnType } from "convex/server";
import { AnimatePresence } from "motion/react";
import { useLocalStorage } from "usehooks-ts";
import { RepoSectionGroup } from "@/lib/components/sidebar/_components/RepoSectionGroup";
import { SessionListShowMore } from "@/lib/components/sidebar/_components/SessionListShowMore";
import { SidebarSessionListRow } from "@/lib/components/sidebar/_components/SidebarSessionListRow";
import { SharedLayoutNav } from "@/lib/components/sidebar/SharedLayoutNav";
import {
  repoBasePaths,
  sessionRowMatchesPath,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { previewSessions } from "@/lib/components/sidebar/_utils/sessionListPreview";
import {
  sortSessionsForSidebar,
  type SessionSortOrder,
} from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];

const OPEN_STATUSES = SESSION_LIST_STATUSES.filter(
  (status) => status !== "finished",
);

interface StatusGroupsProps {
  entries: ReadonlyArray<{ repo: RepoWithLogo; sessions: SessionListItem[] }>;
  pathname: string;
  onNavigate?: () => void;
  onRenameRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  onArchiveRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  sessionSortOrder: SessionSortOrder;
  sessionPreviewCount: number;
}

/**
 * The global Sessions sidebar's open work grouped by status
 * (`sessionListStatus`): one collapsible group per status across every app.
 * Finished work is the separate `FinishedSessionsGroup`. Rows mix apps, so
 * each starts with its app logo unless it shows the question or working mark.
 */
export function GlobalSessionStatusGroups({
  entries,
  ...rest
}: StatusGroupsProps) {
  const [toggled, setToggled] = useLocalStorage<SessionListStatus[]>(
    "eva:sessions-status-groups-toggled:v1",
    [],
  );
  const repoById = new Map(entries.map((entry) => [entry.repo._id, entry.repo]));
  const sessions = sortSessionsForSidebar(
    entries.flatMap((entry) => entry.sessions),
    rest.sessionSortOrder,
  );
  return OPEN_STATUSES.map((status) => {
    const open = !toggled.includes(status);
    return (
      <RepoSectionGroup
        key={status}
        repos={[]}
        label={SESSION_LIST_STATUS_LABELS[status]}
        open={open}
        onOpenChange={() =>
          setToggled((prev) =>
            prev.includes(status)
              ? prev.filter((s) => s !== status)
              : [...prev, status],
          )
        }
      >
        <StatusGroupRows
          {...rest}
          status={status}
          rows={sessions.flatMap((session) => {
            const repo = repoById.get(session.repoId);
            return repo && sessionListStatus(session) === status
              ? [{ session, repo }]
              : [];
          })}
        />
      </RepoSectionGroup>
    );
  });
}

function StatusGroupRows({
  status,
  rows,
  pathname,
  onNavigate,
  onRenameRequest,
  onArchiveRequest,
  sessionPreviewCount,
}: Omit<StatusGroupsProps, "entries" | "sessionSortOrder"> & {
  status: SessionListStatus;
  rows: Array<{ session: SessionListItem; repo: RepoWithLogo }>;
}) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  if (rows.length === 0) {
    return (
      <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
        No sessions
      </p>
    );
  }
  const keyed = rows.map((row) => ({ ...row, _id: row.session._id }));
  const selectedId =
    keyed.find((row) => sessionRowMatchesPath(row.repo, row.session, pathname))
      ?._id ?? null;
  const { visible, hasOverflow, hiddenCount } = previewSessions(keyed, {
    expanded,
    selectedId,
    limit: sessionPreviewCount,
  });
  return (
    <SharedLayoutNav
      layoutId={`global-sessions-status-${status}`}
      className="space-y-0.5"
    >
      <AnimatePresence initial={false}>
        {visible.map(({ session, repo }) => (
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
            onArchiveRequest={onArchiveRequest}
            showApp
          />
        ))}
      </AnimatePresence>
      {hasOverflow ? (
        <SessionListShowMore
          expanded={expanded}
          hiddenCount={hiddenCount}
          onToggle={() => setExpanded((prev) => !prev)}
        />
      ) : null}
    </SharedLayoutNav>
  );
}
