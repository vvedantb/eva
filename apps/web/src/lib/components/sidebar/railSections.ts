import type { ComponentType } from "react";
import {
  BarChartIcon,
  BoardIcon,
  DocumentIcon,
  FlaskIcon,
  ReviewIcon,
  type IconProps,
} from "@vvedantb/ui";
import { IconSunrise } from "@tabler/icons-react";
import type { RailSection } from "@/lib/components/sidebar/sidebarPanelState";

export type RailTileGroup = "catch-up" | "work" | "insight";

interface RailSectionTile {
  section: RailSection | "projects" | "stats" | "today";
  label: string;
  icon: ComponentType<IconProps>;
  inSimpleView: boolean;
  group: RailTileGroup;
}

/**
 * Cross-app destinations the rail opens. "catch-up" (Today) joins Home and
 * Inbox at the top; "work" is Projects, then Sessions (the rail places
 * Sessions); "insight" is Documents, Reviews, Testing Arena and
 * Stats. The list sections show every app as a group in the panel; the rest
 * filter by app on the page.
 */
export const RAIL_SECTION_TILES: readonly RailSectionTile[] = [
  { group: "work", section: "projects", label: "Projects", icon: BoardIcon, inSimpleView: true },
  {
    section: "docs",
    label: "Documents",
    icon: DocumentIcon,
    inSimpleView: true,
    group: "insight",
  },
  {
    section: "reviews",
    label: "Reviews",
    icon: ReviewIcon,
    inSimpleView: false,
    group: "insight",
  },
  {
    section: "testing-arena",
    label: "Testing Arena",
    icon: FlaskIcon,
    inSimpleView: true,
    group: "insight",
  },
  {
    section: "stats",
    label: "Stats",
    icon: BarChartIcon,
    inSimpleView: true,
    group: "insight",
  },
  {
    section: "today",
    label: "Today",
    icon: IconSunrise,
    inSimpleView: true,
    group: "catch-up",
  },
];

export function railSectionLabel(section: RailSection): string {
  return RAIL_SECTION_TILES.find((t) => t.section === section)?.label ?? "";
}
