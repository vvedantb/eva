import { ContextMenuItem, DropdownMenuItem } from "@vvedantb/ui";
import { IconPencil, IconTrash } from "@tabler/icons-react";

export interface TeamRepoCardMenuItemsProps {
  variant: "context" | "dropdown";
  isOwner: boolean;
  onRename: () => void;
  onRemove: () => void;
}

export function TeamRepoCardMenuItems({
  variant,
  isOwner,
  onRename,
  onRemove,
}: TeamRepoCardMenuItemsProps) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;

  return (
    <>
      <Item onClick={onRename}>
        <IconPencil size={16} />
        Rename
      </Item>
      {isOwner ? (
        <Item onClick={onRemove}>
          <IconTrash size={16} />
          Remove from team
        </Item>
      ) : null}
    </>
  );
}
