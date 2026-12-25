import { BulkActionBar, type BulkBarAction } from "@vvedantb/ui";
import { IconTrash } from "@tabler/icons-react";

interface ProjectsBulkBarProps {
  isSelecting: boolean;
  selectedCount: number;
  totalCount: number;
  onExitSelect: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onArchive: () => void;
}

export function ProjectsBulkBar({
  isSelecting,
  selectedCount,
  totalCount,
  onExitSelect,
  onSelectAll,
  onClearSelection,
  onArchive,
}: ProjectsBulkBarProps) {
  const archiveAction: BulkBarAction = {
    key: "archive",
    label: "Delete All",
    shortLabel: "Delete",
    icon: IconTrash,
    showSkipHint: true,
    onClick: onArchive,
  };

  return (
    <BulkActionBar
      barKey="projects-bulk-bar"
      isSelecting={isSelecting}
      selectedCount={selectedCount}
      totalCount={totalCount}
      onExitSelect={onExitSelect}
      onSelectAll={onSelectAll}
      onClearSelection={onClearSelection}
      primaryActions={[]}
      destructiveAction={archiveAction}
    />
  );
}
