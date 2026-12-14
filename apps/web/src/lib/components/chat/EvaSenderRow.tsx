import { BUBBLE_CHAT_NAME } from "@eva/shared";
import { IconEva } from "@vvedantb/ui/brand";

/** The Eva mark and "Eva" above a coordinator reply, as a teammate's name row. */
export function EvaSenderRow() {
  return (
    <div className="flex items-center gap-2 px-1">
      <IconEva title="Eva" size={16} />
      <span className="text-2xs font-medium text-muted-foreground">
        {BUBBLE_CHAT_NAME.coordinator}
      </span>
    </div>
  );
}
