import type { ReactNode } from "react";
import {
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  ContextMenuLabel,
  DropdownMenuLabel,
  ConfirmSkipHint,
  skipConfirmTitle,
  toast,
} from "@vvedantb/ui";
import { type Id, api } from "@eva/backend";
import { archiveCopy } from "@eva/shared";
import { BOARD_COPY, type BoardWork } from "@eva/shared/boardAction";
import type { FunctionReturnType } from "convex/server";
import {
  IconTrash,
  IconArrowMoveRight,
  IconClipboard,
  IconCopy,
  IconExternalLink,
  IconGitBranch,
  IconGitPullRequest,
  IconLayoutKanban,
  IconLink,
  IconPlayerPlay,
} from "@tabler/icons-react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import {
  statusConfig,
  TASK_STATUSES,
  type TaskStatus,
} from "@/lib/components/tasks/TaskStatusBadge";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { PrActionsSubmenus } from "@/lib/components/pr-menu/PrActionsSubmenus";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";
import { useBoardAction } from "@/lib/hooks/useBoardAction";
import { patchQuickTask } from "@/lib/components/quick-tasks/patchQuickTask";

export type GroupedCodebase = FunctionReturnType<
  typeof api.githubRepos.listGroupedByCodebase
>[number];
type Project = FunctionReturnType<typeof api.projects.list>[number];

export interface TaskCardMenuItemsProps {
  variant: "context" | "dropdown";
  id: Id<"sessions">;
  title: string;
  status: TaskStatus;
  href?: string;
  showOpenInNewTab?: boolean;
  leading?: ReactNode;
  showRunEva?: boolean;
  projectId?: Id<"projects">;
  repoId?: Id<"githubRepos">;
  groupedCodebases?: GroupedCodebase[];
  projects?: Project[];
  archived?: boolean;
  boardSession?: BoardWork;
  onArchive: () => void;
  onMove: (targetId: Id<"githubRepos">) => void;
}

export function TaskCardMenuItems({
  variant,
  id,
  title,
  status,
  href,
  showOpenInNewTab = false,
  leading,
  showRunEva = true,
  projectId,
  repoId,
  groupedCodebases,
  projects,
  archived = false,
  boardSession,
  onArchive,
  onMove,
}: TaskCardMenuItemsProps) {
  const updateStatus = useMutation(
    api.sessions.updateStatus,
  ).withOptimisticUpdate((localStore, args) => {
    patchQuickTask(localStore, args.id, {
      workStatus: args.status,
      updatedAt: Date.now(),
    });
  });
  const startExecution = useMutation(api.sessions.startExecution);

  const runFacts = useQuery(api.sessions.getRunFacts, { sessionId: id });
  const taskPrs = useOwnerPullRequests({ kind: "session", sessionId: id });
  const projectPrUrl =
    taskPrs.length === 0
      ? projects?.find((project) => project._id === projectId)?.prUrl
      : undefined;
  const branchName = taskPrs[0]?.headBranch;

  const canRun = status === "todo" && runFacts?.hasRuns === false;
  const StatusIcon = statusConfig[status].icon;

  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;
  const Sub = variant === "context" ? ContextMenuSub : DropdownMenuSub;
  const SubTrigger =
    variant === "context" ? ContextMenuSubTrigger : DropdownMenuSubTrigger;
  const SubContent =
    variant === "context" ? ContextMenuSubContent : DropdownMenuSubContent;
  const RadioGroup =
    variant === "context" ? ContextMenuRadioGroup : DropdownMenuRadioGroup;
  const RadioItem =
    variant === "context" ? ContextMenuRadioItem : DropdownMenuRadioItem;
  const MenuSeparator =
    variant === "context" ? ContextMenuSeparator : DropdownMenuSeparator;
  const MenuLabel =
    variant === "context" ? ContextMenuLabel : DropdownMenuLabel;
  const iconSize = variant === "context" ? 16 : 14;

  const moveTargets = groupedCodebases?.filter((codebase) =>
    codebase.apps.some((app) => app._id !== repoId),
  );
  const hasMoveTargets = !archived && moveTargets && moveTargets.length > 0;
  const hasPrGroup = taskPrs.length > 0 || projectPrUrl !== undefined;

  return (
    <>
      {leading ? (
        <>
          {leading}
          <MenuSeparator />
        </>
      ) : null}

      {showRunEva && status === "todo" && !projectId && !archived && (
        <>
          <Item
            disabled={!canRun}
            onSelect={() => {
              void catchMutationError(
                startExecution({ id }),
                "Couldn't start task",
                "task-run",
              );
            }}
          >
            <IconPlayerPlay size={iconSize} />
            Run Eva
          </Item>
          <MenuSeparator />
        </>
      )}

      {archived ? null : (
        <>
          <Sub>
            <SubTrigger>
              <StatusIcon size={iconSize} />
              Status
            </SubTrigger>
            <SubContent>
              <RadioGroup
                value={status}
                onValueChange={(value) => {
                  const matched = TASK_STATUSES.find((s) => s === value);
                  if (!matched) return;
                  void catchMutationError(
                    updateStatus({ id, status: matched }),
                    "Couldn't change the status",
                    "task-status",
                  );
                }}
              >
                {TASK_STATUSES.map((s) => {
                  const cfg = statusConfig[s];
                  const Icon = cfg.icon;
                  return (
                    <RadioItem key={s} value={s}>
                      <Icon size={iconSize} className={cfg.text} />
                      {cfg.label}
                    </RadioItem>
                  );
                })}
              </RadioGroup>
            </SubContent>
          </Sub>

          <MenuSeparator />
        </>
      )}

      {showOpenInNewTab && href ? (
        <Item
          onSelect={() => {
            window.open(href, "_blank", "noopener,noreferrer");
          }}
        >
          <IconExternalLink size={iconSize} />
          Open in new tab
        </Item>
      ) : null}
      <Sub>
        <SubTrigger>
          <IconCopy size={iconSize} />
          Copy
        </SubTrigger>
        <SubContent>
          <Item
            onSelect={() => {
              void navigator.clipboard.writeText(title);
            }}
          >
            <IconClipboard size={iconSize} />
            Title
          </Item>
          {href ? (
            <Item
              onSelect={() => {
                void navigator.clipboard.writeText(
                  window.location.origin + href,
                );
              }}
            >
              <IconLink size={iconSize} />
              Link
            </Item>
          ) : null}
          {branchName ? (
            <Item
              onSelect={() => {
                void navigator.clipboard.writeText(branchName).then(() => {
                  toast.success("Branch name copied");
                });
              }}
            >
              <IconGitBranch size={iconSize} />
              Branch name
            </Item>
          ) : null}
        </SubContent>
      </Sub>

      {hasPrGroup ? (
        <>
          <MenuSeparator />
          <PrActionsSubmenus variant={variant} prs={taskPrs} />
          {projectPrUrl ? (
            <Item
              onSelect={() => {
                window.open(projectPrUrl, "_blank", "noopener,noreferrer");
              }}
            >
              <IconGitPullRequest size={iconSize} />
              View PR
            </Item>
          ) : null}
        </>
      ) : null}

      <MenuSeparator />

      {hasMoveTargets && (
        <Sub>
          <SubTrigger>
            <IconArrowMoveRight size={iconSize} />
            Move to codebase
          </SubTrigger>
          <SubContent className="max-h-80 overflow-y-auto">
            {moveTargets.map((codebase) => {
              const availableApps = codebase.apps.filter(
                (app) => app._id !== repoId,
              );
              if (availableApps.length === 0) return null;

              if (!codebase.isMonorepo || availableApps.length === 1) {
                const app = availableApps[0];
                return (
                  <Item
                    key={app._id}
                    title={skipConfirmTitle("Move")}
                    onSelect={() => {
                      onMove(app._id);
                    }}
                  >
                    {codebase.displayName}
                    <ConfirmSkipHint />
                  </Item>
                );
              }

              return (
                <Sub key={codebase.codebase}>
                  <SubTrigger>{codebase.displayName}</SubTrigger>
                  <SubContent>
                    <MenuLabel className="text-xs text-muted-foreground">
                      Apps
                    </MenuLabel>
                    {availableApps.map((app) => (
                      <Item
                        key={app._id}
                        title={skipConfirmTitle("Move")}
                        onSelect={(e) => {
                          e.preventDefault();
                          onMove(app._id);
                        }}
                      >
                        {app.appName}
                        <ConfirmSkipHint />
                      </Item>
                    ))}
                  </SubContent>
                </Sub>
              );
            })}
          </SubContent>
        </Sub>
      )}
      {boardSession ? (
        <RemoveFromBoardItem
          Item={Item}
          iconSize={iconSize}
          sessionId={id}
          session={boardSession}
        />
      ) : null}
      {archived ? null : (
        <Item
          title={skipConfirmTitle(archiveCopy("task").label)}
          onSelect={() => {
            onArchive();
          }}
        >
          <IconTrash size={iconSize} />
          {archiveCopy("task").label}
          <ConfirmSkipHint />
        </Item>
      )}
    </>
  );
}

function RemoveFromBoardItem({
  Item,
  iconSize,
  sessionId,
  session,
}: {
  Item: typeof ContextMenuItem | typeof DropdownMenuItem;
  iconSize: number;
  sessionId: Id<"sessions">;
  session: BoardWork;
}) {
  const { boardAction, run } = useBoardAction({ kind: "session", id: sessionId }, session);
  if (boardAction !== "remove") return null;
  return (
    <Item onSelect={() => void run("remove")}>
      <IconLayoutKanban size={iconSize} />
      {BOARD_COPY.remove.label}
    </Item>
  );
}
