import { useLocalStorage } from "usehooks-ts";
import {
  SIDE_PANEL_RAIL_LABELLED_WIDTH_PX,
  SIDE_PANEL_RAIL_WIDTH_PX,
} from "@vvedantb/ui";

const STORAGE_KEY = "eva:sandbox-rail:labels";

interface SandboxRailLabels {
  showLabels: boolean;
  setShowLabels: (showLabels: boolean) => void;
}

export function useSandboxRailLabels(): SandboxRailLabels {
  const [showLabels, setShowLabels] = useLocalStorage<boolean>(
    STORAGE_KEY,
    false,
  );
  return { showLabels, setShowLabels };
}

export function useSandboxRailWidthPx(): number {
  const { showLabels } = useSandboxRailLabels();
  return showLabels
    ? SIDE_PANEL_RAIL_LABELLED_WIDTH_PX
    : SIDE_PANEL_RAIL_WIDTH_PX;
}
