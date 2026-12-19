import { cn } from "@vvedantb/ui";
import { SESSIONS_ROW_X } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";

/** A status section's plain heading in the Sessions and Projects sidebars (Needs you, Working, ...). */
export function SidebarSectionLabel({ label }: { label: string }) {
  return (
    <p className={cn("py-1.5 text-xs font-medium text-muted-foreground", SESSIONS_ROW_X)}>
      {label}
    </p>
  );
}
