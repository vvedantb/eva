import { Link } from "@tanstack/react-router";
import type { ComponentType } from "react";
import {
  cn,
  BoardIcon,
  ChecklistIcon,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { ActiveTasksBadge } from "@/lib/components/sidebar/ActiveTasksBadge";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
  sidebarSectionLabelClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { useSimpleView } from "@/lib/hooks/useSimpleView";
import type { RepoDoc } from "@/lib/components/sidebar/sidebarPanelState";

type RepoMainNavIcon = ComponentType<{
  size?: number;
  className?: string;
}>;

type RepoMainNavItem = {
  name: string;
  href: string;
  icon: RepoMainNavIcon;
  devOnly?: boolean;
};

type RepoMainNavGroup = {
  label: string;
  items: RepoMainNavItem[];
  devOnly?: boolean;
};

interface RepoNavSectionsProps {
  repoBasePath: string;
  pathname: string;
  collapsed: boolean;
  repo: RepoDoc | null | undefined;
  onNavigate: () => void;
}

/**
 * Per-repo build-pipeline navigation (Ship) for the active repo. The far-left
 * `RepoRail` handles switching between repos and holds Inbox, Documents,
 * Reviews, Testing Arena, Stats, Today and Settings.
 */
export function RepoNavSections({
  repoBasePath,
  pathname,
  collapsed,
  repo,
  onNavigate,
}: RepoNavSectionsProps) {
  const isDev = import.meta.env.DEV;
  const simpleView = useSimpleView();

  const repoNavigation = (() => {
    const allGroups: RepoMainNavGroup[] = [
      {
        label: "Ship",
        items: [
          {
            name: "Projects",
            href: `${repoBasePath}/projects`,
            icon: BoardIcon,
          },
          {
            name: "Quick Tasks",
            href: `${repoBasePath}/quick-tasks`,
            icon: ChecklistIcon,
          },
        ],
      },
    ];
    return allGroups.flatMap((g) => {
      if (g.devOnly && !isDev) return [];
      const items = g.items.filter((i) => isDev || !i.devOnly);
      if (items.length === 0) return [];
      return [{ ...g, items }];
    });
  })();

  const navItemClass = (isActive: boolean) =>
    sidebarNavLinkClass(isActive, collapsed);

  const renderRepoNavItem = (item: RepoMainNavItem) => {
    const isActive = pathname.startsWith(item.href);

    const linkElement = (
      <SharedLayoutNavSurface
        key={item.name}
        itemId={item.name}
        isActive={isActive}
      >
        <Link
          to={item.href}
          onClick={onNavigate}
          className={navItemClass(isActive)}
        >
          <item.icon
            size={19}
            className={cn(
              "shrink-0",
              isActive ? "text-sidebar-primary" : "text-muted-foreground",
            )}
          />
          {!collapsed && <span className="truncate">{item.name}</span>}
          {item.name === "Quick Tasks" && !collapsed && !simpleView && repo && (
            <ActiveTasksBadge repoId={repo._id} />
          )}
        </Link>
      </SharedLayoutNavSurface>
    );

    if (collapsed) {
      return (
        <Tooltip key={item.name}>
          <TooltipTrigger asChild>{linkElement}</TooltipTrigger>
          <TooltipContent side="right">{item.name}</TooltipContent>
        </Tooltip>
      );
    }

    return linkElement;
  };

  return (
    <SharedLayoutNav layoutId="repo-main-nav" className="space-y-4">
      {repoNavigation.map((group) => (
        <div key={group.label}>
          {!collapsed ? (
            <p className={sidebarSectionLabelClass}>{group.label}</p>
          ) : null}
          <div className="space-y-1">{group.items.map(renderRepoNavItem)}</div>
        </div>
      ))}
    </SharedLayoutNav>
  );
}
