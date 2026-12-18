import { useLocalStorage } from "usehooks-ts";
import {
  isSectionRailView,
  railViewStorageKey,
  type RailView,
  type RailViewSection,
} from "@eva/shared/railView";

export function useRailView(
  section: RailViewSection,
): [RailView, (view: RailView) => void] {
  const [stored, setStored] = useLocalStorage<string>(
    railViewStorageKey(section),
    "list",
  );
  return [isSectionRailView(section, stored) ? stored : "list", setStored];
}
