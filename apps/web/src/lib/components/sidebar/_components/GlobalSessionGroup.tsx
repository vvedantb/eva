import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { Spinner, CountPop, countLabel } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { useNewWork } from "@/lib/components/new-work/useNewWork";
import { AnimatePresence } from "motion/react";
import {
  RepoSectionGroup,
  RepoSectionGroupAction,
} from "@/lib/components/sidebar/_components/RepoSectionGroup";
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
  type SessionListMode,
  type SessionSortOrder,
} from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";
import { isSessionSidebarActive } from "@/routes/_repo/$owner/$repo/sessions/_utils/sessionReadOnly";

type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];

interface GlobalSessionGroupProps {
  repo: RepoWithLogo;
  pathname: string;
  sessions: SessionListItem[] | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate?: () => void;
  onRenameRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  onMarkDoneRequest: (session: SessionListItem, repo: RepoWithLogo) => void;
  sessionSortOrder: SessionSortOrder;
  sessionPreviewCount: number;
  listMode: SessionListMode;
}

/**
 * One collapsible app group in the global Sessions sidebar: logo + title,
 * `+` â†’ that app's sessions composer, then Active or Archived rows for the
 * current list mode (capped with Show more).
 */
export function GlobalSessionGroup({
  repo,
  pathname,
  sessions: sourceSessions,
  open,
  onOpenChange,
  onNavigate,
  onRenameRequest,
  onMarkDoneRequest,
  sessionSortOrder,
  sessionPreviewCount,
  listMode,
}: GlobalSessionGroupProps) {
  const navigate = useNavigate();
  const newWork = useNewWork();
  const [isListExpanded, setIsListExpanded] = useState(false);
  const label = repoDisplayLabel(repo);
  const baseUrl = `${repoBasePaths(repo)[0]}/sessions`;
  const openFork = (segment: string) => {
    navigate({ to: `${baseUrl}/${segment}` });
    onNavigate?.();
  };

  const isLoading = sourceSessions === undefined;
  const sortedSessions = sortSessionsForSidebar(
    sourceSessions ?? [],
    sessionSortOrder,
  );
  const selectedSessionId =
    sortedSessions.find((session) =>
      sessionRowMatchesPath(repo, session, pathname),
    )?._id ?? null;
  const {
    visible: visibleSessions,
    hasOverflow,
    hiddenCount,
  } = previewSessions(sortedSessions, {
    expanded: isListExpanded,
    selectedId: selectedSessionId,
    limit: sessionPreviewCount,
  });
  const simpleNavigation = useSimpleViewPart("navigation");
  const runningCount =
    sourceSessions?.filter(
      (s) => s.status === "active" && isSessionSidebarActive(s),
    ).length ?? 0;
  const runningLabel =
    listMode === "active" && !simpleNavigation ? countLabel(runningCount) : null;
  const hasNoResults = !isLoading && sortedSessions.length === 0;

  return (
    <RepoSectionGroup
      repos={[repo]}
      label={label}
      open={open}
      onOpenChange={onOpenChange}
      badge={
        <CountPop
          label={runningLabel}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0"
        >
          <span className="size-1.5 rounded-full bg-emerald-500" />
          <span className="text-2xs font-medium tabular-nums text-muted-foreground">
            {runningCount}
          </span>
        </CountPop>
      }
      action={
        listMode === "active" ? (
          <RepoSectionGroupAction
            label={`New session in ${label}`}
            icon={IconPlus}
            onClick={() => {
              newWork.open({ repoId: repo._id });
              onNavigate?.();
            }}
          />
        ) : null
      }
    >
      {isLoading ? (
        <div className="flex items-center justify-center py-3">
          <Spinner size="sm" />
        </div>
      ) : hasNoResults ? (
        <div className="px-2.5 py-3 text-center">
          <p className="text-xs font-medium text-foreground">
            {listMode === "archived"
              ? "No done sessions"
              : "No sessions yet"}
          </p>
          <p className="mt-0.5 text-2xs text-muted-foreground">
            {listMode === "archived"
              ? "Archive a thread from its menu."
              : "Press + to start one."}
          </p>
        </div>
      ) : (
        <SharedLayoutNav
          layoutId={`global-sessions-${repo._id}-${listMode}`}
          className="space-y-0.5"
        >
          <AnimatePresence initial={false}>
            {visibleSessions.map((session) => (
              <SidebarSessionListRow
                key={session._id}
                session={session}
                repo={repo}
                pathname={pathname}
                listMode={listMode}
                onNavigate={onNavigate}
                onForkNavigate={openFork}
                onRenameRequest={onRenameRequest}
                onMarkDoneRequest={onMarkDoneRequest}
              />
            ))}
          </AnimatePresence>
          {hasOverflow ? (
            <SessionListShowMore
              expanded={isListExpanded}
              hiddenCount={hiddenCount}
              onToggle={() => setIsListExpanded((prev) => !prev)}
            />
          ) : null}
        </SharedLayoutNav>
      )}
    </RepoSectionGroup>
  );
}
