import { useQueries, useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { perRepoQueryCache, sessionListEntries, sessionListStatus } from "@eva/shared";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { CenteredSpinner, useRequestConfirm } from "@vvedantb/ui";
import { GlobalSessionGroup } from "@/lib/components/sidebar/_components/GlobalSessionGroup";
import { GlobalSessionStatusGroups } from "@/lib/components/sidebar/_components/GlobalSessionStatusGroups";
import { FinishedSessionsGroup } from "@/lib/components/sidebar/_components/FinishedSessionsGroup";
import { RailViewTabs } from "@/lib/components/sidebar/_components/RailViewTabs";
import {
  filterSessionsStartedBy,
  SESSIONS_APP_GROUPS_OPEN_KEY,
} from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { useSessionsSidebarSettings } from "@/lib/components/sidebar/useSessionsSidebarSettings";
import { useSidebarAppGroupOpen } from "@/lib/components/sidebar/useSidebarAppGroupOpen";
import { entityPathSegment } from "@/lib/numId";
import { useArchiveSession } from "@/lib/components/sidebar/useArchiveSession";
import {
  SessionDialogs,
  type SessionArchiveTarget,
  type SessionRenameTarget,
} from "@/lib/components/sidebar/SessionDialogs";

type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];
type RepoRow = FunctionReturnType<typeof api.githubRepos.list>[number];

interface GlobalSessionsSidebarProps {
  pathname: string;
  onNavigate?: () => void;
}

const sessionListQueries = perRepoQueryCache<
  typeof api.sessions.list,
  RepoRow["_id"]
>();

function listedSessions(
  result: SessionListItem[] | Error | undefined,
): SessionListItem[] | undefined {
  return result === undefined || result instanceof Error ? undefined : result;
}

/**
 * Cross-repo Sessions list for the rail entry point: started work, every
 * accessible app as a collapsible group (or one group per status, from the
 * options menu), then the folded, paged Finished group. To do lives on the
 * Board only.
 */
export function GlobalSessionsSidebar({
  pathname,
  onNavigate,
}: GlobalSessionsSidebarProps) {
  const { settings } = useSessionsSidebarSettings();
  const { request: requestConfirm } = useRequestConfirm();
  const { archive } = useArchiveSession();
  const repos = useQuery(api.githubRepos.list, {});
  const { isGroupOpen, setGroupOpen } = useSidebarAppGroupOpen(pathname, {
    storageKey: SESSIONS_APP_GROUPS_OPEN_KEY,
    sectionSegment: "/sessions",
    repos,
  });
  const [sessionToRename, setSessionToRename] =
    useState<SessionRenameTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [sessionToArchive, setSessionToArchive] =
    useState<SessionArchiveTarget | null>(null);

  const sessionsByRepoId = useQueries(
    sessionListQueries(
      api.sessions.list,
      "active",
      (repos ?? []).map((repo) => repo._id),
    ),
  );
  const currentUserId = useQuery(api.auth.me, settings.showAll ? "skip" : {});
  const visibleSessions = (repoId: RepoRow["_id"]) => {
    const rows = listedSessions(sessionsByRepoId[repoId]);
    return settings.showAll
      ? rows
      : filterSessionsStartedBy(rows, currentUserId);
  };

  const orderedEntries =
    repos === undefined
      ? undefined
      : sessionListEntries(
          repos.map((repo) => ({
            repo,
            sessions: visibleSessions(repo._id),
          })),
          settings.appSortOrder,
        );
  const statusEntries = (orderedEntries ?? []).map((entry) => ({
    repo: entry.repo,
    sessions: (entry.sessions ?? []).filter(
      (session) => sessionListStatus(session) !== "finished",
    ),
  }));
  const liveFinishedRows = (orderedEntries ?? []).flatMap((entry) =>
    (entry.sessions ?? []).flatMap((session) =>
      sessionListStatus(session) === "finished"
        ? [{ session, repo: entry.repo }]
        : [],
    ),
  );
  const onRenameRequest = (session: SessionListItem) => {
    setSessionToRename({ session });
    setRenameValue(session.title);
  };
  const onArchiveRequest = (session: SessionListItem, groupRepo: RepoRow) => {
    const pathSegment = entityPathSegment(session);
    if (!pathSegment) return;
    const target = { session, repo: groupRepo, pathSegment };
    requestConfirm(
      () => setSessionToArchive(target),
      () => {
        void archive(target, pathname, () => {
          setSessionToArchive(null);
          if (onNavigate) onNavigate();
        });
      },
    );
  };

  return (
    <>
      <div className="flex-1 px-0 pb-1">
        <div className="pb-2 pt-1">
          <RailViewTabs
            section="sessions"
            pathname={pathname}
            onNavigate={onNavigate}
          />
        </div>
        {orderedEntries === undefined ? (
          <CenteredSpinner label="Loading sessions" className="min-h-48" />
        ) : orderedEntries.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm font-medium text-foreground">No apps yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Connect a codebase from Home.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {settings.grouping === "status" ? (
              <GlobalSessionStatusGroups
                entries={statusEntries}
                pathname={pathname}
                onNavigate={onNavigate}
                sessionSortOrder={settings.sessionSortOrder}
                sessionPreviewCount={settings.sessionPreviewCount}
                onRenameRequest={onRenameRequest}
                onArchiveRequest={onArchiveRequest}
              />
            ) : (
              orderedEntries.map((entry) => (
                <GlobalSessionGroup
                  key={entry._id}
                  repo={entry.repo}
                  pathname={pathname}
                  sessions={entry.sessions}
                  open={isGroupOpen(entry.repo)}
                  onOpenChange={(open) => {
                    setGroupOpen(entry.repo._id, open);
                  }}
                  onNavigate={onNavigate}
                  sessionSortOrder={settings.sessionSortOrder}
                  sessionPreviewCount={settings.sessionPreviewCount}
                  listMode="active"
                  onRenameRequest={onRenameRequest}
                  onArchiveRequest={onArchiveRequest}
                />
              ))
            )}
            <FinishedSessionsGroup
              repos={orderedEntries.map((entry) => entry.repo)}
              onlyMine={!settings.showAll}
              liveRows={settings.grouping === "status" ? liveFinishedRows : []}
              pathname={pathname}
              onNavigate={onNavigate}
              onRenameRequest={onRenameRequest}
              onArchiveRequest={onArchiveRequest}
            />
          </div>
        )}
      </div>

      <SessionDialogs
        pathname={pathname}
        renameTarget={sessionToRename}
        renameValue={renameValue}
        onRenameValueChange={setRenameValue}
        onCloseRename={() => setSessionToRename(null)}
        archiveTarget={sessionToArchive}
        onCloseArchive={() => setSessionToArchive(null)}
        onArchived={onNavigate}
      />
    </>
  );
}
