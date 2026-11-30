import type { ComponentType } from "react";
import {
  DocumentIcon,
  FlaskIcon,
  ReviewIcon,
  type IconProps,
} from "@vvedantb/ui";
import type { RailSection } from "@/lib/components/sidebar/sidebarPanelState";

interface RailSectionTile {
  section: RailSection;
  label: string;
  icon: ComponentType<IconProps>;
  inSimpleView: boolean;
}

/** Cross-repo sections the rail opens; each lists every app as a group. */
export const RAIL_SECTION_TILES: readonly RailSectionTile[] = [
  { section: "docs", label: "Documents", icon: DocumentIcon, inSimpleView: true },
  { section: "reviews", label: "Reviews", icon: ReviewIcon, inSimpleView: false },
  {
    section: "testing-arena",
    label: "Testing Arena",
    icon: FlaskIcon,
    inSimpleView: true,
  },
];

export function railSectionLabel(section: RailSection): string {
  return RAIL_SECTION_TILES.find((t) => t.section === section)?.label ?? "";
}
