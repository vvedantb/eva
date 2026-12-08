import { IconChevronRight } from "@tabler/icons-react";
import { cn } from "@vvedantb/ui";
import {
  BreadcrumbSwitcher,
  type BreadcrumbSwitcherItem,
} from "@/lib/components/BreadcrumbSwitcher";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";

interface RepoSectionBreadcrumbProps {
  sectionLabel: string;
  onSectionClick: () => void;
  entityLabel: string;
  entitySwitcher?: {
    ariaLabel: string;
    emptyLabel: string;
    items: BreadcrumbSwitcherItem[];
  };
  size?: "sm" | "base";
}

/** Single-line section breadcrumb: Section > entity (truncates / marquees on overflow). */
export function RepoSectionBreadcrumb({
  sectionLabel,
  onSectionClick,
  entityLabel,
  entitySwitcher,
  size = "base",
}: RepoSectionBreadcrumbProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 w-full items-center gap-1.5 overflow-hidden",
        size === "sm" ? "text-sm" : "text-base",
      )}
    >
      <button
        type="button"
        onClick={onSectionClick}
        className="shrink-0 whitespace-nowrap font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        {sectionLabel}
      </button>
      <IconChevronRight
        size={14}
        className="shrink-0 text-muted-foreground/50"
      />
      {entitySwitcher ? (
        <BreadcrumbSwitcher
          label={entityLabel}
          ariaLabel={entitySwitcher.ariaLabel}
          emptyLabel={entitySwitcher.emptyLabel}
          items={entitySwitcher.items}
        />
      ) : (
        <MarqueeOnHover className="min-w-0 flex-1 font-semibold">
          {entityLabel}
        </MarqueeOnHover>
      )}
    </div>
  );
}
