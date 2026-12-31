import type { ReactNode } from "react";
import { cn } from "@vvedantb/ui";
import type { Icon as IconComponent } from "@vvedantb/ui/icons";

type StatusTone = "top" | "positive" | "warning" | "risk" | "neutral";

const toneClass: Record<StatusTone, string> = {
  top: "bg-warning/15 text-warning",
  positive: "bg-success/15 text-success",
  warning: "bg-status-progress-subtle text-status-progress",
  risk: "bg-destructive/10 text-destructive",
  neutral: "bg-surface-secondary text-muted-foreground",
};

export function StatusChip({
  tone,
  icon: Icon,
  children,
}: {
  tone: StatusTone;
  icon?: IconComponent;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        toneClass[tone],
      )}
    >
      {Icon && <Icon size={12} />}
      {children}
    </span>
  );
}
