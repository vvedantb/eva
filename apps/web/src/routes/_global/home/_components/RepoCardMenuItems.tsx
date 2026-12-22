import { ContextMenuItem, DropdownMenuItem } from "@vvedantb/ui";
import { IconEyeOff, IconPencil } from "@tabler/icons-react";

export interface RepoCardMenuItemsProps {
  variant: "context" | "dropdown";
  onRename: () => void;
  onHide: () => void;
}

export function RepoCardMenuItems({
  variant,
  onRename,
  onHide,
}: RepoCardMenuItemsProps) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;

  return (
    <>
      <Item onClick={onRename}>
        <IconPencil size={16} />
        Rename
      </Item>
      <Item onClick={onHide}>
        <IconEyeOff size={16} />
        Hide
      </Item>
    </>
  );
}
