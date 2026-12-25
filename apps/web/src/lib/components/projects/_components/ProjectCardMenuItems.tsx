import { Fragment } from "react";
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
  ConfirmSkipHint,
  convexErrorMessage,
  skipConfirmTitle,
  toast,
} from "@vvedantb/ui";
import { api, type Id } from "@eva/backend";
import {
  PROJECT_MENU_LABELS,
  projectCopyActions,
  projectMenuActions,
  type ProjectCopyAction,
  type ProjectMenuAction,
} from "@eva/shared";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  IconArrowBackUp,
  IconCheck,
  IconClipboard,
  IconCopy,
  IconExternalLink,
  IconGitBranch,
  IconLayoutKanban,
  IconLink,
  IconPencil,
  IconSparkles,
  IconTrash,
  IconUserPlus,
} from "@tabler/icons-react";
import { PrActionsSubmenus } from "@/lib/components/pr-menu/PrActionsSubmenus";
import { useBoardAction } from "@/lib/hooks/useBoardAction";
import { useSetProjectCompleted } from "@/lib/components/projects/useSetProjectCompleted";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";

type User = FunctionReturnType<typeof api.users.listAll>[number];

export interface ProjectCardMenuItemsProps {
  variant: "context" | "dropdown";
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  title: string;
  creatorId: Id<"users">;
  personal?: true;
  projectLead?: Id<"users">;
  currentUserId?: Id<"users">;
  users?: User[];
  href?: string;
  showOpenInNewTab?: boolean;
  showPrActions?: boolean;
  branchName?: string;
  onLeadChange: (value: string) => void;
  onEdit?: () => void;
  onRenameRequest?: () => void;
  archived?: boolean;
  completed?: boolean;
  onArchive: () => void;
}

export function ProjectCardMenuItems({
  variant,
  projectId,
  repoId,
  title,
  creatorId,
  personal,
  projectLead,
  currentUserId,
  users,
  href,
  showOpenInNewTab = false,
  showPrActions = true,
  branchName,
  onLeadChange,
  onEdit,
  onRenameRequest,
  archived = false,
  completed = false,
  onArchive,
}: ProjectCardMenuItemsProps) {
  const prs = useOwnerPullRequests({ kind: "project", projectId });
  const regenerateTitle = useAction(api.textGen.regenerateProjectTitle);
  const setCompleted = useSetProjectCompleted();
  const { boardAction, run: runBoardAction } = useBoardAction(
    { kind: "project", id: projectId },
    { repoId, userId: creatorId, projectLead, personal },
  );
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
  const iconSize = variant === "context" ? 16 : 14;
  const labels = PROJECT_MENU_LABELS;
  const groups = projectMenuActions({ archived, completed, boardAction });

  const hasPrGroup = showPrActions && prs.length > 0;

  const copyItem = (action: ProjectCopyAction) => {
    switch (action) {
      case "copyTitle":
        return (
          <Item
            key={action}
            onSelect={() => {
              void navigator.clipboard.writeText(title);
            }}
          >
            <IconClipboard size={iconSize} />
            {labels.copyTitle}
          </Item>
        );
      case "copyLink":
        return (
          <Item
            key={action}
            onSelect={() => {
              if (href) {
                void navigator.clipboard.writeText(
                  window.location.origin + href,
                );
              }
            }}
          >
            <IconLink size={iconSize} />
            {labels.copyLink}
          </Item>
        );
      case "copyBranchName":
        return (
          <Item
            key={action}
            onSelect={() => {
              if (!branchName) return;
              void navigator.clipboard.writeText(branchName).then(() => {
                toast.success("Branch name copied");
              });
            }}
          >
            <IconGitBranch size={iconSize} />
            {labels.copyBranchName}
          </Item>
        );
    }
  };

  const item = (action: ProjectMenuAction) => {
    switch (action) {
      case "rename":
        return onRenameRequest ? (
          <Item key={action} onSelect={onRenameRequest}>
            <IconPencil size={iconSize} />
            {labels.rename}
          </Item>
        ) : null;
      case "regenerateTitle":
        return onRenameRequest ? (
          <Item
            key={action}
            onSelect={() => {
              const toastId = "project-regenerate-title";
              toast.loading("Regenerating title…", { id: toastId });
              regenerateTitle({ projectId }).then(
                () => toast.dismiss(toastId),
                (error) =>
                  toast.error(
                    convexErrorMessage(error, "Couldn't regenerate title"),
                    { id: toastId },
                  ),
              );
            }}
          >
            <IconSparkles size={iconSize} />
            {labels.regenerateTitle}
          </Item>
        ) : null;
      case "projectLead":
        return (
          <Fragment key={action}>
            <Sub>
              <SubTrigger>
                <IconUserPlus size={iconSize} />
                {labels.projectLead}
              </SubTrigger>
              <SubContent>
                <RadioGroup
                  value={projectLead ?? "none"}
                  onValueChange={onLeadChange}
                >
                  {currentUserId ? (
                    <>
                      <RadioItem value={currentUserId}>
                        Set myself as lead
                      </RadioItem>
                      <MenuSeparator />
                    </>
                  ) : null}
                  <RadioItem value="none">No lead</RadioItem>
                  {(users ?? []).map((user) => (
                    <RadioItem data-pii key={user._id} value={user._id}>
                      {user.fullName ?? user.firstName ?? "Unknown"}
                    </RadioItem>
                  ))}
                </RadioGroup>
              </SubContent>
            </Sub>
            {onEdit ? (
              <Item onSelect={onEdit}>
                <IconPencil size={iconSize} />
                Edit details
              </Item>
            ) : null}
          </Fragment>
        );
      case "markDone":
        return (
          <Item key={action} onSelect={() => void setCompleted(projectId, true)}>
            <IconCheck size={iconSize} />
            {labels.markDone}
          </Item>
        );
      case "reopen":
        return (
          <Item key={action} onSelect={() => void setCompleted(projectId, false)}>
            <IconArrowBackUp size={iconSize} />
            {labels.reopen}
          </Item>
        );
      case "copy":
        return (
          <Fragment key={action}>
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
                {labels.copy}
              </SubTrigger>
              <SubContent>
                {projectCopyActions({
                  hasLink: href !== undefined,
                  branchName,
                }).map(copyItem)}
              </SubContent>
            </Sub>
          </Fragment>
        );
      case "addToBoard":
        return (
          <Item key={action} onSelect={() => void runBoardAction("add")}>
            <IconLayoutKanban size={iconSize} />
            {labels.addToBoard}
          </Item>
        );
      case "removeFromBoard":
        return (
          <Item key={action} onSelect={() => void runBoardAction("remove")}>
            <IconLayoutKanban size={iconSize} />
            {labels.removeFromBoard}
          </Item>
        );
      case "archive":
        return (
          <Item
            key={action}
            onSelect={onArchive}
            title={skipConfirmTitle(labels.archive)}
          >
            <IconTrash size={iconSize} />
            {labels.archive}
            <ConfirmSkipHint />
          </Item>
        );
    }
  };

  return (
    <>
      {groups.map((group, index) => (
        <Fragment key={group.join()}>
          {index === groups.length - 1 && hasPrGroup ? (
            <>
              <MenuSeparator />
              <PrActionsSubmenus variant={variant} prs={prs} />
            </>
          ) : null}
          {index > 0 ? <MenuSeparator /> : null}
          {group.map(item)}
        </Fragment>
      ))}
    </>
  );
}
