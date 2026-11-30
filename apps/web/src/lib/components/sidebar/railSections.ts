import type { ComponentType } from "react";
import {
  BarChartIcon,
  DocumentIcon,
  FlaskIcon,
  ReviewIcon,
  type IconProps,
} from "@vvedantb/ui";
import type { RailSection } from "@/lib/components/sidebar/sidebarPanelState";

interface RailSectionTile {
  section: RailSection | "stats";
  label: string;
  icon: ComponentType<IconProps>;
  inSimpleView: boolean;
}

/**
 * Cross-app destinations the rail opens. The list sections show every app as
 * a group in the panel; Stats has no panel and filters by app on the page.
 */
export const RAIL_SECTION_TILES: readonly RailSectionTile[] = [
  { section: "docs", label: "Documents", icon: DocumentIcon, inSimpleView: true },
  { section: "reviews", label: "Reviews", icon: ReviewIcon, inSimpleView: false },
  {
    section: "testing-arena",
    label: "Testing Arena",
    icon: FlaskIcon,
    inSimpleView: true,
  },
  { section: "stats", label: "Stats", icon: BarChartIcon, inSimpleView: true },
];

export function railSectionLabel(section: RailSection): string {
  return RAIL_SECTION_TILES.find((t) => t.section === section)?.label ?? "";
}
