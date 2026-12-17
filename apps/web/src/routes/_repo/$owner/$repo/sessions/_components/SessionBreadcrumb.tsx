import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { BreadcrumbSwitcherItem } from "@/lib/components/BreadcrumbSwitcher";
import { RepoSectionBreadcrumb } from "@/lib/components/RepoSectionBreadcrumb";
import { SESSIONS_BOARD_PATH } from "@/lib/components/sidebar/railViewPaths";
import { sessionHrefForRow } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { sortSessionsForSidebar } from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { isSessionSidebarActive } from "../_utils/sessionReadOnly";

interface SessionBreadcrumbProps {
  sessionId: Id<"sessions">;
  title: string;
}

/** `Sessions > <title>`, where the leaf switches between the repo's active sessions. */
export function SessionBreadcrumb({
  sessionId,
  title,
}: SessionBreadcrumbProps) {
  const navigate = useNavigate();
  const { repo } = useRepo();
  const sessions = useQuery(api.sessions.list, { repoId: repo._id });

  const items: BreadcrumbSwitcherItem[] = sortSessionsForSidebar(
    (sessions ?? []).filter(
      (session) =>
        isSessionSidebarActive(session) && entityPathSegment(session) !== null,
    ),
    "updated_at",
  ).map((session) => ({
    key: session._id,
    label: session.title,
    href: sessionHrefForRow(repo, session),
    isActive: session._id === sessionId,
  }));

  return (
    <RepoSectionBreadcrumb
      size="sm"
      sectionLabel="Sessions"
      onSectionClick={() =>
        navigate({ to: SESSIONS_BOARD_PATH, search: { app: repo._id } })
      }
      entityLabel={title}
      entitySwitcher={{
        ariaLabel: "Switch session",
        emptyLabel: "No active sessions",
        items,
      }}
    />
  );
}
