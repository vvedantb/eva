import { ContextMenuItem, DropdownMenuItem, ConfirmSkipHint, skipConfirmTitle } from "@vvedantb/ui";
import {
  IconExternalLink,
  IconLayoutDashboard,
  IconMessage,
  IconTrash,
} from "@tabler/icons-react";

export interface ArtifactCardMenuItemsProps {
  variant: "context" | "dropdown";
  onOpen: () => void;
  onOpenInNewTab: () => void;
  onOpenSource?: () => void;
  sourceLabel?: string;
  onDelete: () => void;
}

export function ArtifactCardMenuItems({
  variant,
  onOpen,
  onOpenInNewTab,
  onOpenSource,
  sourceLabel,
  onDelete,
}: ArtifactCardMenuItemsProps) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;

  return (
    <>
      <Item onClick={onOpen}>
        <IconLayoutDashboard size={16} />
        Open
      </Item>
      <Item onClick={onOpenInNewTab}>
        <IconExternalLink size={16} />
        Open in new tab
      </Item>
      {onOpenSource && sourceLabel ? (
        <Item onClick={onOpenSource}>
          <IconMessage size={16} />
          Open {sourceLabel}
        </Item>
      ) : null}
      <Item
        className="text-destructive"
        onClick={onDelete}
        title={skipConfirmTitle("Delete")}
      >
        <IconTrash size={16} />
        Delete
        <ConfirmSkipHint />
      </Item>
    </>
  );
}
