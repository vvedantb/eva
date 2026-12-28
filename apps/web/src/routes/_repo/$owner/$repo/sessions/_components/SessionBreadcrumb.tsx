import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { BreadcrumbSwitcherItem } from "@/lib/components/BreadcrumbSwitcher";
import { AppTitleSwitcher } from "@/lib/components/AppTitleSwitcher";
import { sessionHrefForRow } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { sortSessionsForSidebar } from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { useRepo } from "@/lib/contexts/RepoContext";
import { entityPathSegment } from "@/lib/numId";
import { isSessionSidebarActive } from "../_utils/sessionReadOnly";

interface SessionBreadcrumbProps {
  sessionId: Id<"sessions">;
  title: string;
}

export function SessionBreadcrumb({
  sessionId,
  title,
}: SessionBreadcrumbProps) {
  const { repo } = useRepo();
  const [open, setOpen] = useState(false);
  const sessions = useQuery(api.sessions.list, open ? { repoId: repo._id } : "skip");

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
    <AppTitleSwitcher
      label={title}
      ariaLabel="Switch session"
      emptyLabel="No active sessions"
      onOpenChange={setOpen}
      items={sessions === undefined ? undefined : items}
    />
  );
}
