import type { ComponentType } from "react";
import {
  AutomationIcon,
  BarChartIcon,
  BoardIcon,
  DocumentIcon,
  FlaskIcon,
  ReviewIcon,
  type IconProps,
} from "@vvedantb/ui";
import { IconSunrise } from "@tabler/icons-react";
import type { RailSection } from "@/lib/components/sidebar/sidebarPanelState";

export type RailTileGroup = "catch-up" | "main";

interface RailSectionTile {
  section: RailSection | "projects" | "automations" | "stats" | "today";
  label: string;
  icon: ComponentType<IconProps>;
  inSimpleView: boolean;
  group: RailTileGroup;
}

/**
 * Cross-app destinations the rail opens. "catch-up" (Today) joins Home and
 * Inbox at the top. "main" is one group: Projects, then Sessions (the rail
 * places Sessions), Documents, Reviews, Testing Arena, Automations and Stats,
 * in that order. The list sections show every app as a group in the panel; the
 * rest filter by app on the page.
 */
export const RAIL_SECTION_TILES: readonly RailSectionTile[] = [
  { group: "main", section: "projects", label: "Projects", icon: BoardIcon, inSimpleView: true },
  { group: "main", section: "docs", label: "Documents", icon: DocumentIcon, inSimpleView: true },
  { group: "main", section: "reviews", label: "Reviews", icon: ReviewIcon, inSimpleView: false },
  {
    group: "main",
    section: "testing-arena",
    label: "Testing Arena",
    icon: FlaskIcon,
    inSimpleView: true,
  },
  {
    group: "main",
    section: "automations",
    label: "Automations",
    icon: AutomationIcon,
    inSimpleView: false,
  },
  { group: "main", section: "stats", label: "Stats", icon: BarChartIcon, inSimpleView: true },
  { group: "catch-up", section: "today", label: "Today", icon: IconSunrise, inSimpleView: true },
];

export function railSectionLabel(section: RailSection): string {
  return RAIL_SECTION_TILES.find((t) => t.section === section)?.label ?? "";
}
