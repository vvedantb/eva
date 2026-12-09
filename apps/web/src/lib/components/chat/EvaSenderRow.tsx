import { BUBBLE_CHAT_NAME } from "@eva/shared";
import { EvaIcon } from "@/lib/components/EvaIcon";

/** The Eva mark and "Eva" above a coordinator reply, as a teammate's name row. */
export function EvaSenderRow() {
  return (
    <div className="flex items-center gap-2 px-1">
      <EvaIcon size={16} label={null} disc={false} />
      <span className="text-2xs font-medium text-muted-foreground">
        {BUBBLE_CHAT_NAME.coordinator}
      </span>
    </div>
  );
}
