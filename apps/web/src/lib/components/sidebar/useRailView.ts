import { useLocalStorage } from "usehooks-ts";
import {
  isSectionRailView,
  railViewStorageKey,
  type RailView,
  type RailViewSection,
} from "@eva/shared/railView";

/** A rail section's last view on this device (List, Board or Timeline). */
export function useRailView(
  section: RailViewSection,
): [RailView, (view: RailView) => void] {
  const [stored, setStored] = useLocalStorage<string>(
    railViewStorageKey(section),
    "list",
  );
  return [isSectionRailView(section, stored) ? stored : "list", setStored];
}
