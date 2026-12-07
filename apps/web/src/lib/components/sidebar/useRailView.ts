import { useLocalStorage } from "usehooks-ts";
import {
  isRailView,
  railViewStorageKey,
  type RailView,
  type RailViewSection,
} from "@eva/shared/railView";

/** A rail section's last view on this device (List or Board). */
export function useRailView(
  section: RailViewSection,
): [RailView, (view: RailView) => void] {
  const [stored, setStored] = useLocalStorage<string>(
    railViewStorageKey(section),
    "list",
  );
  return [isRailView(stored) ? stored : "list", setStored];
}
