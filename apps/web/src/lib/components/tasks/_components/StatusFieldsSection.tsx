import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { displayStatus, type WorkSession } from "@eva/shared";
import { patchLoadedQuery } from "@vvedantb/server";
import type { FunctionReturnType } from "convex/server";
import type { TaskStatus } from "../TaskStatusBadge";
import {
  FIELD_ROW_CLASS,
  FIELD_TEXT_CLASS,
  FieldsSection,
} from "@/lib/components/fields/FieldsSection";
import { ModelSelectWithTraits } from "@/lib/components/ModelSelectWithTraits";
import { useTaskChatBinding } from "../TaskSandboxChatPanel";
import { LabelsField } from "@/lib/components/labels/LabelsField";
import { NewProjectModal } from "@/lib/components/projects/NewProjectModal";
import { useViewVercelDeployment } from "@/lib/hooks/useViewVercelDeployment";
import {
  BaseBranchRow,
  DeploymentRow,
  PrioritySelectField,
  ProjectSelectField,
  StatusSelectField,
  type TaskDeploymentStatus,
} from "./StatusFieldsControls";


interface StatusFieldsSectionProps {
  taskId: Id<"sessions">;
  task: WorkSession | undefined;
  status: TaskStatus | undefined;
  projects: FunctionReturnType<typeof api.projects.list> | undefined;
  baseBranch: string;
  deploymentStatus: TaskDeploymentStatus;
  allTags: string[];
  readOnly: boolean;
}

export function StatusFieldsSection({
  taskId,
  task,
  status,
  projects,
  baseBranch,
  deploymentStatus,
  allTags,
  readOnly,
}: StatusFieldsSectionProps) {
  const viewVercelDeployment = useViewVercelDeployment();
  const updateTask = useTaskUpdate();
  const updateStatus = useMutation(
    api.sessions.updateStatus,
  ).withOptimisticUpdate((localStore, args) => {
    patchLoadedQuery(
      localStore,
      api.sessions.getWork,
      { id: args.id },
      (cached) => cached && { ...cached, workStatus: args.status },
    );
  });
  const [isCreatingProject, setIsCreatingProject] = useState(false);

  const projectOptions = projects ?? [];

  return (
    <div className="space-y-4">
      <FieldsSection title="Properties">
        <StatusSelectField
          taskId={taskId}
          status={status}
          shownStatus={task ? displayStatus(task) : status}
          updateStatus={updateStatus}
          disabled={readOnly}
        />

        <PrioritySelectField
          taskId={taskId}
          priority={task?.priority}
          updateTask={updateTask}
          disabled={readOnly}
        />

        <TaskModelRow taskId={taskId} disabled={readOnly} />

        <BaseBranchRow
          taskId={taskId}
          hasProject={Boolean(task?.projectId)}
          status={status}
          baseBranch={baseBranch}
          updateTask={updateTask}
          disabled={readOnly}
        />

        <DeploymentRow
          viewVercelDeployment={viewVercelDeployment}
          deploymentStatus={deploymentStatus}
        />
      </FieldsSection>

      <FieldsSection title="Labels">
        <LabelsField
          tags={task?.tags}
          allTags={allTags}
          onChange={(tags) => updateTask({ id: taskId, tags })}
          disabled={readOnly}
        />
      </FieldsSection>

      <FieldsSection title="Project">
        <ProjectSelectField
          taskId={taskId}
          projectId={task?.projectId}
          projectOptions={projectOptions}
          onCreateProject={() => setIsCreatingProject(true)}
          updateTask={updateTask}
          disabled={readOnly}
        />
        <NewProjectModal
          isOpen={isCreatingProject}
          onClose={() => setIsCreatingProject(false)}
          onCreated={(id) => updateTask({ id: taskId, projectId: id })}
        />
      </FieldsSection>
    </div>
  );
}

function TaskModelRow({
  taskId,
  disabled,
}: {
  taskId: Id<"sessions">;
  disabled: boolean;
}) {
  const binding = useTaskChatBinding(taskId);
  return (
    <div className={FIELD_ROW_CLASS}>
      <ModelSelectWithTraits
        value={binding.model}
        options={binding.modelOptions}
        onValueChange={binding.setModel}
        accounts={binding.accounts}
        accountId={binding.providerAccountId ?? null}
        onAccountChange={(next) =>
          void binding.switchProviderAccount(
            binding.resolveAccountId(next) ?? null,
          )
        }
        traits={binding.displayTraits}
        onTraitsChange={binding.onTraitsChange}
        disabled={disabled || binding.isSwitchingAccount}
        className={`px-0 ${FIELD_TEXT_CLASS}`}
      />
    </div>
  );
}

function useTaskUpdate() {
  return useMutation(api.sessions.updateWork).withOptimisticUpdate(
    (localStore, args) => {
      const {
        id: _id,
        repoId: _repoId,
        priority,
        projectId,
        ...safeFields
      } = args;
      const nullSafe = {
        ...safeFields,
        ...(priority !== undefined ? { priority: priority ?? undefined } : {}),
        ...(projectId !== undefined
          ? { projectId: projectId ?? undefined }
          : {}),
      };
      patchLoadedQuery(
        localStore,
        api.sessions.getWork,
        { id: args.id },
        (cached) => cached && { ...cached, ...nullSafe },
      );
    },
  );
}
