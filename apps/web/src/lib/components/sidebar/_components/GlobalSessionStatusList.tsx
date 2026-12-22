import { useNavigate } from "@tanstack/react-router";
import type { api } from "@eva/backend";
import { sessionListSections } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { FunctionReturnType } from "convex/server";
import { AnimatePresence } from "motion/react";
import { SidebarSessionListRow } from "@/lib/components/sidebar/_components/SidebarSessionListRow";
import { SharedLayoutNav } from "@/lib/components/sidebar/SharedLayoutNav";
import {
  repoBasePaths,
  sessionRowMatchesPath,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { useOpenChatUnread } from "@/lib/components/sidebar/_utils/useOpenChatUnread";
import { SidebarSectionLabel } from "@/lib/components/sidebar/_components/SidebarSectionLabel";
import type { SessionSortOrder } from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];
type Row = { session: SessionListItem; repo: RepoWithLogo };

interface StatusListProps {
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
 * The global Sessions sidebar grouped by status (`sessionListSections`):
 * Needs you, Unread, Working, Awake and Asleep, each shown only when it has
 * rows.
 * Rows mix apps, so each starts with its app logo unless it shows the
 * question or working mark.
 */
export function GlobalSessionStatusList({
  entries,
  sessionSortOrder,
  ...rowProps
}: StatusListProps) {
  const sandboxHidden = useSimpleViewPart("sandboxControls");
  const unreadOf = useOpenChatUnread(
    entries
      .flatMap(({ repo, sessions }) => (sessions ?? []).map((session) => ({ repo, session })))
      .find(({ repo, session }) => sessionRowMatchesPath(repo, session, rowProps.pathname))?.session,
  );
  const sections = sessionListSections(entries, sessionSortOrder, sandboxHidden, unreadOf);
  if (sections.length === 0) {
    return (
      <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
        No sessions
      </p>
    );
  }
  return sections.map((section) => (
    <div key={section.key}>
      {section.label === undefined ? null : (
        <SidebarSectionLabel label={section.label} />
      )}
      <SectionRows
        {...rowProps}
        layoutId={`global-sessions-${section.key}`}
        rows={section.rows}
      />
    </div>
  ));
}

function SectionRows({
  layoutId,
  rows,
  pathname,
  onNavigate,
  onRenameRequest,
  onMarkDoneRequest,
}: Omit<StatusListProps, "entries" | "sessionSortOrder"> & {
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
