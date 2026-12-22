import { DropdownMenuItem } from "@vvedantb/ui";
import { IconSparkles } from "@tabler/icons-react";

export function RecapChatMenuItem({ onSelect }: { onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect}>
      <IconSparkles size={14} />
      Recap chat
    </DropdownMenuItem>
  );
}
