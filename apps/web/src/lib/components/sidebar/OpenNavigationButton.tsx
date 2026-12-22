import { cn, Button } from "@vvedantb/ui";
import { IconMenu2 } from "@tabler/icons-react";
import { useSidebar } from "@/lib/contexts/SidebarContext";

export function OpenNavigationButton({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  const { setMobileOpen } = useSidebar();
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={() => setMobileOpen(true)}
      className={cn("motion-press md:hidden active:scale-[0.96]", className)}
    >
      <IconMenu2 size={16} />
      {label}
    </Button>
  );
}
