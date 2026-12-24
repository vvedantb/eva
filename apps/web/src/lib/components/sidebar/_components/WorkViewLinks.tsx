import { Link } from "@tanstack/react-router";
import { IconLayoutKanban, IconTimeline } from "@tabler/icons-react";
import { Button, cn } from "@vvedantb/ui";
import { useWorkView } from "@/lib/components/sidebar/useWorkView";
import {
  BOARD_PATH,
  PROJECTS_TIMELINE_PATH,
  workViewAt,
} from "@/lib/components/sidebar/workViewPaths";

const VIEWS = [
  { path: BOARD_PATH, label: "Board", icon: IconLayoutKanban },
  { path: PROJECTS_TIMELINE_PATH, label: "Timeline", icon: IconTimeline },
] as const;

/**
 * The buttons at the top of the Work sidebar that open the board and the
 * timeline. Picking one saves it as the page the rail's Work item opens.
 */
export function WorkViewLinks({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate: () => void;
}) {
  const [, setView] = useWorkView();
  const current = workViewAt(pathname);
  return (
    <div className="flex items-center gap-1 px-2 pb-1">
      {VIEWS.map(({ path, label, icon: Icon }) => (
        <Button
          key={path}
          asChild
          size="xs"
          variant="secondary"
          className={cn(
            "flex-1 gap-1.5",
            path === current
              ? "text-sidebar-primary"
              : "bg-transparent text-muted-foreground hover:text-sidebar-foreground",
          )}
        >
          <Link
            to={path}
            aria-current={path === current ? "page" : undefined}
            onClick={() => {
              setView(path);
              onNavigate();
            }}
          >
            <Icon size={14} />
            {label}
          </Link>
        </Button>
      ))}
    </div>
  );
}
