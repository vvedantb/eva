import { Link } from "@tanstack/react-router";
import type { Icon } from "@tabler/icons-react";
import { Button, cn } from "@vvedantb/ui";

/** A page button under a sidebar panel's New button, lit while its page is open. */
export function PinnedViewLink({
  to,
  label,
  icon: ViewIcon,
  isActive,
  onClick,
}: {
  to: string;
  label: string;
  icon: Icon;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      asChild
      size="xs"
      variant="secondary"
      className={cn(
        "flex-1 gap-1.5",
        isActive
          ? "text-sidebar-primary"
          : "bg-transparent text-muted-foreground hover:text-sidebar-foreground",
      )}
    >
      <Link
        to={to}
        aria-current={isActive ? "page" : undefined}
        onClick={onClick}
      >
        <ViewIcon size={14} />
        {label}
      </Link>
    </Button>
  );
}
