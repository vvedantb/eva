import { useNavigate } from "@tanstack/react-router";
import type {
  WorkApp,
  WorkProjectRow,
  WorkRow,
  WorkSession,
} from "@eva/shared/workRows";
import { AnimatePresence } from "motion/react";
import {
  isProjectSelected,
  SidebarProjectRow,
} from "@/lib/components/sidebar/_components/SidebarProjectRow";
import { SharedLayoutNav } from "@/lib/components/sidebar/SharedLayoutNav";
import { SidebarSessionRow } from "@/lib/components/sidebar/SidebarSessionRow";
import {
  repoBasePaths,
  sessionRowMatchesPath,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";

export interface WorkRowActions {
  pathname: string;
  onNavigate?: () => void;
  onRenameRequest: (session: WorkSession) => void;
  onMarkDoneRequest: (session: WorkSession, repo: WorkApp) => void;
  onDeleteRequest: (session: WorkSession, repo: WorkApp) => void;
}

export function isWorkRowOpen(row: WorkRow, pathname: string): boolean {
  return row.kind === "project"
    ? isProjectSelected(row, pathname)
    : sessionRowMatchesPath(row.repo, row.session, pathname);
}

/** Project and session rows of one Work section. `showApp` starts each with its app logo, for lists that mix apps. */
export function WorkRows({
  layoutId,
  rows,
  showApp = false,
  ...actions
}: WorkRowActions & {
  layoutId: string;
  rows: WorkRow[];
  showApp?: boolean;
}) {
  return (
    <SharedLayoutNav layoutId={layoutId} className="space-y-0.5">
      <AnimatePresence initial={false}>
        {rows.map((row) =>
          row.kind === "project" ? (
            <ProjectRow
              key={row._id}
              row={row}
              showApp={showApp}
              {...actions}
            />
          ) : (
            <SessionRow
              key={row._id}
              session={row.session}
              repo={row.repo}
              showApp={showApp}
              {...actions}
            />
          ),
        )}
      </AnimatePresence>
    </SharedLayoutNav>
  );
}

function ProjectRow({
  row,
  showApp,
  pathname,
  onNavigate,
}: WorkRowActions & { row: WorkProjectRow; showApp: boolean }) {
  return (
    <SidebarProjectRow
      row={row}
      isSelected={isWorkRowOpen(row, pathname)}
      showApp={showApp}
      onNavigate={onNavigate}
    />
  );
}

function SessionRow({
  session,
  repo,
  showApp,
  pathname,
  onNavigate,
  onRenameRequest,
  onMarkDoneRequest,
  onDeleteRequest,
}: WorkRowActions & {
  session: WorkSession;
  repo: WorkApp;
  showApp: boolean;
}) {
  const navigate = useNavigate();
  return (
    <SidebarSessionRow
      session={session}
      repo={repo}
      isSelected={sessionRowMatchesPath(repo, session, pathname)}
      onNavigate={onNavigate}
      onRenameRequest={onRenameRequest}
      onMarkDoneRequest={(target) => onMarkDoneRequest(target, repo)}
      onDeleteRequest={(target) => onDeleteRequest(target, repo)}
      onForkNavigate={(segment) => {
        void navigate({ to: `${repoBasePaths(repo)[0]}/sessions/${segment}` });
        onNavigate?.();
      }}
      app={showApp ? repo : undefined}
    />
  );
}
