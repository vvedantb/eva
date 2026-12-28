import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  workAppGroups,
  workItemUnread,
  workSections,
  type WorkSection,
} from "@eva/shared";
import {
  useWorkRows,
  type WorkApp,
  type WorkRow,
  type WorkSession,
} from "@eva/shared/workRows";
import { useState } from "react";
import { useLocalStorage } from "usehooks-ts";
import { CenteredSpinner, useRequestConfirm } from "@vvedantb/ui";
import { ArchiveTaskDialog } from "@/lib/components/quick-tasks/_components/ArchiveTaskDialog";
import { AppRepoScope } from "@/lib/contexts/RepoContext";
import { WorkAppGroup } from "@/lib/components/sidebar/_components/WorkAppGroup";
import { WorkStatusSection } from "@/lib/components/sidebar/_components/WorkStatusSection";
import {
  isWorkRowOpen,
  type WorkRowActions,
} from "@/lib/components/sidebar/_components/WorkRows";
import {
  SESSIONS_APP_GROUPS_OPEN_KEY,
  SESSIONS_SECTIONS_CLOSED_KEY,
} from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { useOpenChatUnread } from "@/lib/components/sidebar/_utils/useOpenChatUnread";
import { useSessionsSidebarSettings } from "@/lib/components/sidebar/useSessionsSidebarSettings";
import { useSidebarAppGroupOpen } from "@/lib/components/sidebar/useSidebarAppGroupOpen";
import { entityPathSegment } from "@/lib/numId";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";
import {
  SessionDialogs,
  type SessionRenameTarget,
} from "@/lib/components/sidebar/SessionDialogs";
import type { SessionMarkDoneTarget } from "@/lib/components/sidebar/MarkDoneDialog";

/**
 * Every app's open projects and standalone sessions in one list: status
 * sections (`workSections`) that collapse, or each app as a collapsible group from the
 * options menu. Done work and sessions inside a project are not listed.
 */
export function WorkSidebar({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const { settings } = useSessionsSidebarSettings();
  const { request: requestConfirm } = useRequestConfirm();
  const { markDone } = useMarkSessionDone();
  const repos = useQuery(api.githubRepos.listWithComputers, {});
  const rows = useWorkRows(repos, settings.showAll);
  const [sessionToRename, setSessionToRename] =
    useState<SessionRenameTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [sessionToMarkDone, setSessionToMarkDone] =
    useState<SessionMarkDoneTarget | null>(null);
  const [sessionToDelete, setSessionToDelete] = useState<{
    session: WorkSession;
    repo: WorkApp;
  } | null>(null);

  const onRenameRequest = (session: WorkSession) => {
    setSessionToRename({ session });
    setRenameValue(session.title);
  };
  const onMarkDoneRequest = (session: WorkSession, repo: WorkApp) => {
    const pathSegment = entityPathSegment(session);
    if (!pathSegment) return;
    const target = { session, repo, pathSegment };
    requestConfirm(
      () => setSessionToMarkDone(target),
      () => {
        void markDone(target, () => {
          setSessionToMarkDone(null);
          if (onNavigate) onNavigate();
        });
      },
    );
  };
  const listProps = {
    pathname,
    onNavigate,
    onRenameRequest,
    onMarkDoneRequest,
    onDeleteRequest: (session: WorkSession, repo: WorkApp) =>
      setSessionToDelete({ session, repo }),
  };

  return (
    <>
      <div className="flex-1 px-0 pb-1">
        {repos === undefined || rows === undefined ? (
          <CenteredSpinner label="Loading work" className="min-h-48" />
        ) : repos.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm font-medium text-foreground">No apps yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Connect a codebase from Home.
            </p>
          </div>
        ) : settings.groupBy === "status" ? (
          <StatusList rows={rows} {...listProps} />
        ) : (
          <AppList repos={repos} rows={rows} {...listProps} />
        )}
      </div>

      <SessionDialogs
        renameTarget={sessionToRename}
        renameValue={renameValue}
        onRenameValueChange={setRenameValue}
        onCloseRename={() => setSessionToRename(null)}
        markDoneTarget={sessionToMarkDone}
        onCloseMarkDone={() => setSessionToMarkDone(null)}
        onMarkedDone={onNavigate}
      />
      {sessionToDelete ? (
        <AppRepoScope app={sessionToDelete.repo}>
          <ArchiveTaskDialog
            open
            onClose={() => setSessionToDelete(null)}
            taskId={sessionToDelete.session._id}
            taskTitle={sessionToDelete.session.title}
          />
        </AppRepoScope>
      ) : null}
    </>
  );
}

function StatusList({
  rows,
  ...actions
}: WorkRowActions & { rows: WorkRow[] }) {
  const { settings } = useSessionsSidebarSettings();
  const openRow = rows.find((row) => isWorkRowOpen(row, actions.pathname));
  const unreadOf = useOpenChatUnread(
    openRow && { _id: openRow._id, hasUnread: workItemUnread(openRow) },
  );
  const sections = workSections(rows, {
    order: settings.sessionSortOrder,
    unreadOf,
  });
  const [closed, setClosed] = useLocalStorage<WorkSection[]>(
    SESSIONS_SECTIONS_CLOSED_KEY,
    [],
  );
  const toggleSection = (key: WorkSection) =>
    setClosed((previous) =>
      previous.includes(key)
        ? previous.filter((entry) => entry !== key)
        : [...previous, key],
    );
  return (
    <div className="space-y-2">
      {sections.map((section) => (
        <WorkStatusSection
          key={section.key}
          {...actions}
          sectionKey={section.key}
          label={section.label}
          rows={section.rows}
          open={!closed.includes(section.key)}
          onToggle={() => toggleSection(section.key)}
        />
      ))}
    </div>
  );
}

function AppList({
  repos,
  rows,
  ...actions
}: WorkRowActions & { repos: WorkApp[]; rows: WorkRow[] }) {
  const { settings } = useSessionsSidebarSettings();
  const { isGroupOpen, setGroupOpen } = useSidebarAppGroupOpen(
    actions.pathname,
    {
      storageKey: SESSIONS_APP_GROUPS_OPEN_KEY,
      sectionSegments: ["/sessions", "/projects"],
      repos,
    },
  );
  const groups = workAppGroups(repos, rows, {
    appOrder: settings.appSortOrder,
    order: settings.sessionSortOrder,
  });
  return (
    <div className="space-y-2">
      {groups.map((group) => (
        <WorkAppGroup
          key={group.repo._id}
          {...actions}
          repo={group.repo}
          projects={group.projects}
          sessions={group.sessions}
          previewCount={settings.sessionPreviewCount}
          open={isGroupOpen(group.repo)}
          onOpenChange={(open) => setGroupOpen(group.repo._id, open)}
        />
      ))}
    </div>
  );
}
