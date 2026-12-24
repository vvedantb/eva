import { Link } from "@tanstack/react-router";
import { WORK_SECTION_LABELS, type WorkSection } from "@eva/shared";
import { IconLayoutKanban, IconTimeline } from "@tabler/icons-react";
import { Button, cn } from "@vvedantb/ui";
import { SESSIONS_ROW_X } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import { useWorkView } from "@/lib/components/sidebar/useWorkView";
import {
  PROJECTS_BOARD_PATH,
  PROJECTS_TIMELINE_PATH,
  SESSIONS_BOARD_PATH,
  workViewAt,
  type WorkViewPath,
} from "@/lib/components/sidebar/workViewPaths";

interface SectionView {
  path: WorkViewPath;
  label: string;
  icon: typeof IconLayoutKanban;
}

const SECTION_VIEWS: Partial<Record<WorkSection, readonly SectionView[]>> = {
  projects: [
    { path: PROJECTS_BOARD_PATH, label: "Board", icon: IconLayoutKanban },
    { path: PROJECTS_TIMELINE_PATH, label: "Timeline", icon: IconTimeline },
  ],
  sessions: [
    { path: SESSIONS_BOARD_PATH, label: "Board", icon: IconLayoutKanban },
  ],
};

/**
 * A section's heading in the Work sidebar. Projects and Sessions also hold the
 * buttons that open their board and timeline; picking one saves it as the page
 * the rail's Work item opens.
 */
export function WorkSectionHeader({
  section,
  pathname,
  onNavigate,
}: {
  section: WorkSection;
  pathname: string;
  onNavigate?: () => void;
}) {
  const [, setView] = useWorkView();
  const current = workViewAt(pathname);
  const label = WORK_SECTION_LABELS[section];
  return (
    <div
      className={cn(
        "flex min-h-8 items-center justify-between gap-2",
        SESSIONS_ROW_X,
      )}
    >
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex shrink-0 items-center gap-1">
        {SECTION_VIEWS[section]?.map(({ path, label: view, icon: Icon }) => (
          <Button
            key={path}
            asChild
            size="xs"
            variant="secondary"
            className={cn(
              "h-6 gap-1 text-2xs",
              path === current
                ? "text-sidebar-primary"
                : "bg-transparent text-muted-foreground hover:text-sidebar-foreground",
            )}
          >
            <Link
              to={path}
              aria-label={`${label} ${view.toLowerCase()}`}
              aria-current={path === current ? "page" : undefined}
              onClick={() => {
                setView(path);
                onNavigate?.();
              }}
            >
              <Icon size={12} />
              {view}
            </Link>
          </Button>
        ))}
      </div>
    </div>
  );
}
