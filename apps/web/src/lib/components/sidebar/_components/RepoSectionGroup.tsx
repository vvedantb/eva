import { useState, type ComponentType, type ReactNode } from "react";
import {
  cn,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@vvedantb/ui";
import { IconChevronDown } from "@tabler/icons-react";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { SessionListShowMore } from "@/lib/components/sidebar/_components/SessionListShowMore";
import { previewSessions } from "@/lib/components/sidebar/_utils/sessionListPreview";
import { useSessionsSidebarSettings } from "@/lib/components/sidebar/useSessionsSidebarSettings";
import { SESSIONS_ROW_X } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

interface RepoSectionGroupProps {
  repos: readonly RepoWithLogo[];
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  badge?: ReactNode;
  action?: ReactNode;
  dialogs?: ReactNode;
  children: ReactNode;
}

/**
 * One collapsible group in a cross-repo sidebar (Sessions, Documents,
 * Reviews, Testing Arena): one logo per app + title + chevron, an optional
 * trailing action, then the body. The body unmounts while collapsed, so its queries
 * only run for open groups.
 */
export function RepoSectionGroup({
  repos,
  label,
  open,
  onOpenChange,
  badge,
  action,
  dialogs,
  children,
}: RepoSectionGroupProps) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <div className="flex items-center gap-0.5">
        <CollapsibleTrigger asChild>
          {/* design-check-ignore-next-line — a full-width group header row; Button would force control height and padding */}
          <button
            type="button"
            className={cn(
              "motion-press flex min-w-0 flex-1 items-center gap-2 rounded-menu-item py-1.5 text-left hover:bg-sidebar-accent/50 active:scale-[0.99]",
              SESSIONS_ROW_X,
            )}
          >
            <span className="flex shrink-0 items-center gap-0.5">
              {repos.map((repo) => (
                <RepoLogo
                  key={repo._id}
                  logoUrl={repo.logoUrl}
                  size={18}
                  fallback={
                    // design-check-ignore-next-line — 18px logo tile; no radius token is this small
                    <span className="flex size-[18px] items-center justify-center rounded-sm bg-surface-secondary text-3xs font-semibold text-muted-foreground">
                      {repoDisplayLabel(repo).charAt(0).toUpperCase()}
                    </span>
                  }
                />
              ))}
            </span>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-xs font-medium text-muted-foreground">
                {label}
              </span>
              {badge}
              <IconChevronDown
                size={14}
                className={cn(
                  "shrink-0 text-muted-foreground transition-transform duration-[var(--motion-base)]",
                  !open && "-rotate-90",
                )}
              />
            </span>
          </button>
        </CollapsibleTrigger>
        {action}
      </div>
      <CollapsibleContent>
        <div className="pb-1">{children}</div>
      </CollapsibleContent>
      {dialogs}
    </Collapsible>
  );
}

interface RepoSectionGroupActionProps {
  label: string;
  icon: ComponentType<{ size?: number }>;
  onClick: () => void;
  className?: string;
}

/** Square icon button at the end of a group header (`+`, Test all, …). */
export function RepoSectionGroupAction({
  label,
  icon: Icon,
  onClick,
  className,
}: RepoSectionGroupActionProps) {
  return (
    <Button
      shape="rounded"
      size="icon-sm"
      variant="ghost"
      aria-label={label}
      title={label}
      className={cn(
        "motion-press size-7 max-sm:size-10 shrink-0 rounded-menu-item text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground active:scale-[0.92]",
        className,
      )}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
    >
      <Icon size={14} />
    </Button>
  );
}

/**
 * Caps a group's rows at the Sessions "rows per app" setting, keeping the
 * selected row visible, with a Show more / Show less toggle.
 */
export function useRepoGroupPreview<T extends { _id: string }>(
  rows: T[],
  selectedId: string | null,
): { visible: T[]; showMore: ReactNode } {
  const { settings } = useSessionsSidebarSettings();
  const [expanded, setExpanded] = useState(false);
  const { visible, hasOverflow, hiddenCount } = previewSessions(rows, {
    expanded,
    selectedId,
    limit: settings.sessionPreviewCount,
  });
  return {
    visible,
    showMore: hasOverflow ? (
      <SessionListShowMore
        expanded={expanded}
        hiddenCount={hiddenCount}
        onToggle={() => setExpanded((prev) => !prev)}
      />
    ) : null,
  };
}
