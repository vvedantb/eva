import { ContextMenuItem, DropdownMenuItem } from "@vvedantb/ui";
import {
  IconEyeOff,
  IconPencil,
  IconPhoto,
  IconPhotoOff,
} from "@tabler/icons-react";

export interface RepoCardMenuItemsProps {
  variant: "context" | "dropdown";
  hasLogo: boolean;
  onRename: () => void;
  onPickLogo: () => void;
  onRemoveLogo: () => void;
  onHide: () => void;
}

export function RepoCardMenuItems({
  variant,
  hasLogo,
  onRename,
  onPickLogo,
  onRemoveLogo,
  onHide,
}: RepoCardMenuItemsProps) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;

  return (
    <>
      <Item onClick={onRename}>
        <IconPencil size={16} />
        Rename
      </Item>
      <Item onClick={onPickLogo}>
        <IconPhoto size={16} />
        {hasLogo ? "Change logo" : "Set logo"}
      </Item>
      {hasLogo && (
        <Item onClick={onRemoveLogo}>
          <IconPhotoOff size={16} />
          Remove logo
        </Item>
      )}
      <Item onClick={onHide}>
        <IconEyeOff size={16} />
        Hide
      </Item>
    </>
  );
}
