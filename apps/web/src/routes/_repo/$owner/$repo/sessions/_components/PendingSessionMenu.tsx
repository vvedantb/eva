import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import type { WorkSession } from "@eva/shared";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { IconDots } from "@tabler/icons-react";
import { useRepo } from "@/lib/contexts/RepoContext";
import { SESSIONS_BOARD_PATH } from "@/lib/components/sidebar/workViewPaths";
import { TaskCardMenuItems } from "@/lib/components/quick-tasks/_components/TaskCardMenuItems";
import { useTaskMenu } from "@/lib/components/quick-tasks/_components/useTaskMenu";

/** The header menu of a session that has not run: the same items as its board card. */
export function PendingSessionMenu({
  sessionId,
}: {
  sessionId: Id<"sessions">;
}) {
  const work = useQuery(api.sessions.getWork, { id: sessionId });
  return work ? <PendingMenu work={work} /> : null;
}

function PendingMenu({ work }: { work: WorkSession }) {
  const { basePath } = useRepo();
  const navigate = useNavigate();
  const projects = useQuery(api.projects.list, { repoId: work.repoId });
  const groupedCodebases = useQuery(api.githubRepos.listGroupedByCodebase);
  const { menuProps, dialogs } = useTaskMenu({
    id: work._id,
    title: work.title,
    status: work.workStatus,
    href:
      work.numId !== undefined
        ? `${basePath}/sessions/${work.numId}`
        : undefined,
    projectId: work.projectId,
    repoId: work.repoId,
    groupedCodebases: groupedCodebases ?? undefined,
    projects: projects ?? undefined,
    archived: work.deletedAt !== undefined,
    onRemoved: () => {
      void navigate({ to: SESSIONS_BOARD_PATH });
    },
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size="icon-sm" aria-label="More">
            <IconDots size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <TaskCardMenuItems
            variant="dropdown"
            {...menuProps}
            showRunEva={false}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
    </>
  );
}
