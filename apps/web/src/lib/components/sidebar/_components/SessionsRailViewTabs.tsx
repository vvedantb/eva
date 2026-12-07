import { useNavigate } from "@tanstack/react-router";
import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import {
  isSessionsRailView,
  SESSIONS_RAIL_VIEW_LABELS,
  SESSIONS_RAIL_VIEWS,
} from "@eva/shared/sessionsRailView";
import {
  isSessionsBoardPath,
  sessionsRailHref,
} from "@/lib/components/sidebar/sessionsBoardPath";
import { useSessionsRailView } from "@/lib/components/sidebar/useSessionsRailView";

/**
 * List | Board at the top of the Sessions rail. The tab follows the page
 * (Board is `/sessions/board`); picking one saves it and opens it.
 */
export function SessionsRailViewTabs({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const [, setView] = useSessionsRailView();
  const current = isSessionsBoardPath(pathname) ? "board" : "list";
  return (
    <Tabs
      value={current}
      onValueChange={(value) => {
        if (!isSessionsRailView(value) || value === current) return;
        setView(value);
        void navigate({ to: sessionsRailHref(value) });
        onNavigate?.();
      }}
      className="w-full"
    >
      <TabsList variant="segmented" className="h-8 w-full">
        {SESSIONS_RAIL_VIEWS.map((value) => (
          <TabsTrigger
            key={value}
            value={value}
            className="flex-1 px-2.5 py-1 text-xs"
          >
            {SESSIONS_RAIL_VIEW_LABELS[value]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
