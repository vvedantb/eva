import { useState } from "react";
import type { Doc, Id, api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import {
  Button,
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@vvedantb/ui";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";
import { getUserDisplayName } from "@eva/shared/taskDetail";
import { CHAT_HEADER_ACTIONS_CLASS } from "@/lib/components/ChatPageWrapper";
import { statusConfig, type TaskStatus } from "../TaskStatusBadge";
import { StatusFieldsSection } from "./StatusFieldsSection";
import type { TaskDeploymentStatus } from "./StatusFieldsControls";

/**
 * The task header's properties: a status chip, the reviewer and a
 * "Properties" button. All three open one popover with every field the
 * Properties column used to hold, so the overview gets the full width.
 */
export function TaskPropertiesMenu({
  taskId,
  task,
  status,
  users,
  projects,
  baseBranch,
  deploymentStatus,
  allTags,
  readOnly,
}: {
  taskId: Id<"agentTasks">;
  task: Doc<"agentTasks">;
  status: TaskStatus | undefined;
  users: FunctionReturnType<typeof api.users.listAll> | undefined;
  projects: FunctionReturnType<typeof api.projects.list> | undefined;
  baseBranch: string;
  deploymentStatus: TaskDeploymentStatus;
  allTags: string[];
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  const reviewer = task.assignedTo
    ? users?.find((user) => user._id === task.assignedTo)
    : undefined;
  const config = status ? statusConfig[status] : undefined;
  const StatusIcon = config?.icon;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className={CHAT_HEADER_ACTIONS_CLASS}>
          {config && StatusIcon ? (
            <Button
              size="sm"
              variant="ghost"
              className={`gap-1.5 ${config.text}`}
              onClick={() => setOpen(true)}
            >
              <StatusIcon size={14} />
              {config.label}
            </Button>
          ) : null}
          {reviewer ? (
            <Button
              size="sm"
              variant="ghost"
              className="max-w-40 truncate"
              onClick={() => setOpen(true)}
            >
              {getUserDisplayName(reviewer)}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5"
            onClick={() => setOpen(true)}
          >
            <IconAdjustmentsHorizontal size={14} />
            Properties
          </Button>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        className="max-h-[70vh] w-80 overflow-y-auto scrollbar"
      >
        <StatusFieldsSection
          taskId={taskId}
          task={task}
          status={status}
          users={users}
          projects={projects}
          baseBranch={baseBranch}
          deploymentStatus={deploymentStatus}
          allTags={allTags}
          readOnly={readOnly}
        />
      </PopoverContent>
    </Popover>
  );
}
