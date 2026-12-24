import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  isPendingSession,
  SESSION_PROPERTIES_TAB,
} from "@eva/shared/quickTaskSessionPage";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";
import { CenteredSpinner } from "@vvedantb/ui";
import { FieldsSection } from "@/lib/components/fields/FieldsSection";
import { KeepAlivePane } from "@/lib/components/sandbox/KeepAlivePane";
import { StatusFieldsSection } from "@/lib/components/tasks/_components/StatusFieldsSection";
import { TaskDescription } from "@/lib/components/tasks/_components/TaskDescription";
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
      className="@container h-full min-h-0 overflow-y-auto p-4 scrollbar"
    >
      <SessionProperties sessionId={sessionId} />
    </KeepAlivePane>
  );
}

function SessionProperties({ sessionId }: { sessionId: Id<"sessions"> }) {
  const {
    task,
    status,
    projects,
    baseBranch,
    deploymentStatus,
    isArchived,
    canEditTaskText,
    runFacts,
  } = useTaskDetail(sessionId);
  const allTags = useQuery(
    api.sessions.listTags,
    task ? { repoId: task.repoId } : "skip",
  );
  if (!task) return <CenteredSpinner label="Loading properties" />;
  const fields = (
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
  if (!runFacts || isPendingSession(task, runFacts.hasRuns)) {
    return fields;
  }
  return (
    <div className="space-y-4 @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_15rem] @2xl:gap-6 @2xl:space-y-0">
      <FieldsSection title="Description">
        <div className="px-2">
          <TaskDescription
            description={task.description}
            canEditTaskText={canEditTaskText}
            taskId={sessionId}
          />
        </div>
      </FieldsSection>
      {fields}
    </div>
  );
}
