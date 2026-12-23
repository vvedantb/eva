import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { SESSION_PROPERTIES_TAB } from "@eva/shared/quickTaskSessionPage";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";
import { CenteredSpinner } from "@vvedantb/ui";
import { KeepAlivePane } from "@/lib/components/sandbox/KeepAlivePane";
import { StatusFieldsSection } from "@/lib/components/tasks/_components/StatusFieldsSection";
import { useTaskDetail } from "@/lib/components/tasks/useTaskDetail";
import type { SandboxTabDescriptor } from "./SandboxTabTrigger";

export const PROPERTIES_RAIL_TAB: SandboxTabDescriptor = {
  value: SESSION_PROPERTIES_TAB,
  label: "Properties",
  icon: { kind: "component", Icon: IconAdjustmentsHorizontal },
};

export function SessionPropertiesPane({
  sessionId,
  active,
}: {
  sessionId: Id<"sessions">;
  active: boolean;
}) {
  return (
    <KeepAlivePane
      active={active}
      className="h-full min-h-0 overflow-y-auto p-4 scrollbar"
    >
      <SessionProperties sessionId={sessionId} />
    </KeepAlivePane>
  );
}

function SessionProperties({ sessionId }: { sessionId: Id<"sessions"> }) {
  const { task, status, projects, baseBranch, deploymentStatus, isArchived } =
    useTaskDetail(sessionId);
  const allTags = useQuery(
    api.sessions.listTags,
    task ? { repoId: task.repoId } : "skip",
  );
  if (!task) return <CenteredSpinner label="Loading properties" />;
  return (
    <StatusFieldsSection
      taskId={sessionId}
      task={task}
      status={status}
      projects={projects}
      baseBranch={baseBranch}
      deploymentStatus={deploymentStatus}
      allTags={allTags ?? []}
      readOnly={isArchived}
    />
  );
}
