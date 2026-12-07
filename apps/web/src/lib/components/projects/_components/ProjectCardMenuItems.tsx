import { Fragment, type ReactNode } from "react";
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
  projectCompletedCopy,
  projectCopyActions,
  projectMenuActions,
  type ProjectCopyAction,
  type ProjectMenuAction,
} from "@eva/shared";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  IconArrowBackUp,
  IconCheck,
  IconClipboard,
  IconCopy,
  IconExternalLink,
  IconGitBranch,
  IconLink,
  IconPencil,
  IconSparkles,
  IconTrash,
  IconUserPlus,
} from "@tabler/icons-react";
import { PrActionsSubmenus } from "@/lib/components/pr-menu/PrActionsSubmenus";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";

type User = FunctionReturnType<typeof api.users.listAll>[number];

/**
 * The project menu body, shared by the card's right-click menu, the card's
 * kebab (touch has nothing to right-click), the project header "…" menu and
 * the sidebar project row. The items and groups are `projectMenuActions`, as
 * on the phone; callers turn items on by passing their handler (Rename and
 * Regenerate title need `onRenameRequest`). Web-only extras: Edit details
 * after Project Lead, Open in new tab before Copy, the PR submenus before
 * Archive. Mark as Done / Reopen picks by `completed`. See `TaskCardMenuItems` for the original of this pattern.
 */
export interface ProjectCardMenuItemsProps {
  variant: "context" | "dropdown";
  projectId: Id<"projects">;
  title: string;
  projectLead?: Id<"users">;
  currentUserId?: Id<"users">;
  users?: User[];
  href?: string;
  showOpenInNewTab?: boolean;
  showPrActions?: boolean;
  branchName?: string;
  leading?: ReactNode;
  onLeadChange: (value: string) => void;
  onEdit?: () => void;
  onRenameRequest?: () => void;
  archived?: boolean;
  /** A person marked the project Done (`completedAt`): the menu offers Reopen. */
  completed?: boolean;
  onArchive: () => void;
}

export function ProjectCardMenuItems({
  variant,
  projectId,
  title,
  projectLead,
  currentUserId,
  users,
  href,
  showOpenInNewTab = false,
  showPrActions = true,
  branchName,
  leading,
  onLeadChange,
  onEdit,
  onRenameRequest,
  archived = false,
  completed = false,
  onArchive,
}: ProjectCardMenuItemsProps) {
  const prs = useOwnerPullRequests({ kind: "project", projectId });
  const regenerateTitle = useAction(api.textGen.regenerateProjectTitle);
  const setCompleted = useMutation(api.projects.setCompleted);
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
  const groups = projectMenuActions({ archived, completed });

  const setDone = (next: boolean) => {
    const copy = projectCompletedCopy(next);
    setCompleted({ id: projectId, completed: next }).then(
      () => toast.success(copy.success, { id: "project-completed" }),
      (error) =>
        toast.error(convexErrorMessage(error, copy.failure), {
          id: "project-completed",
        }),
    );
  };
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
                () => toast.success("Title updated", { id: toastId }),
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
          <Item key={action} onSelect={() => setDone(true)}>
            <IconCheck size={iconSize} />
            {labels.markDone}
          </Item>
        );
      case "reopen":
        return (
          <Item key={action} onSelect={() => setDone(false)}>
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
      {leading ? (
        <>
          {leading}
          <MenuSeparator />
        </>
      ) : null}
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
