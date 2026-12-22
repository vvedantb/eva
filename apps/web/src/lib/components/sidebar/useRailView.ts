import { useLocalStorage } from "usehooks-ts";
import {
  railViewStorageKey,
  type RailViewSection,
} from "@eva/shared/railView";
import {
  SIDEBAR_RAIL_VIEWS,
  type SidebarRailView,
} from "@/lib/components/sidebar/railViewPaths";

/** A rail section's last view on this device; its first view (Board) by default. */
export function useRailView(
  section: RailViewSection,
): [SidebarRailView, (view: SidebarRailView) => void] {
  const views = SIDEBAR_RAIL_VIEWS[section];
  const [stored, setStored] = useLocalStorage<string>(
    railViewStorageKey(section),
    views[0].view,
  );
  const view =
    views.find((entry) => entry.view === stored)?.view ?? views[0].view;
  return [view, setStored];
}
