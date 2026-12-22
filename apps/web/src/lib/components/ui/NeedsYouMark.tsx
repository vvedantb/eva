import { cn } from "@vvedantb/ui";
import { IconAlertTriangle } from "@tabler/icons-react";

export function NeedsYouMark({ className }: { className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center text-warning", className)}>
      <IconAlertTriangle size={14} stroke={2} />
      <span className="sr-only">Needs you</span>
    </span>
  );
}
