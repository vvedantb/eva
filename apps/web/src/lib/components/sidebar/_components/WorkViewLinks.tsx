import { IconLayoutKanban, IconTimeline } from "@tabler/icons-react";
import { PinnedViewLink } from "@/lib/components/sidebar/_components/PinnedViewLink";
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
      {VIEWS.map(({ path, label, icon }) => (
        <PinnedViewLink
          key={path}
          to={path}
          label={label}
          icon={icon}
          isActive={path === current}
          onClick={() => {
            setView(path);
            onNavigate();
          }}
        />
      ))}
    </div>
  );
}
