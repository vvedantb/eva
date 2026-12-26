import {
  IconActivity,
  IconAdjustmentsHorizontal,
  IconCamera,
  IconDeviceLaptop,
  IconFlask,
  IconFolders,
  IconKey,
  IconLayoutDashboard,
  IconLayoutGrid,
  IconPlug,
  IconRobot,
  IconServerBolt,
  IconSettings2,
  IconSparkles,
  IconTerminal2,
  IconThumbUp,
  IconUserCog,
  IconUsers,
  IconVariable,
  type IconProps,
} from "@tabler/icons-react-native";
import type { Href } from "expo-router";
import type { ComponentType } from "react";

export const SETTINGS_PAGES: ReadonlyArray<{ title: string; href: Href; icon: ComponentType<IconProps> }> = [
  { title: "Personalisation", href: "/settings/personalisation", icon: IconUserCog },
  { title: "Accounts", href: "/settings/accounts", icon: IconKey },
  { title: "Grok Bot", href: "/settings/grok-bot", icon: IconRobot },
  { title: "Teams", href: "/settings/teams", icon: IconUsers },
  { title: "Computers", href: "/settings/computers", icon: IconDeviceLaptop },
  { title: "Sandboxes", href: "/settings/sandboxes", icon: IconServerBolt },
  { title: "Sandbox status", href: "/settings/sandbox-status", icon: IconActivity },
  { title: "Experimental", href: "/settings/experimental", icon: IconFlask },
];

export const APP_SETTINGS_PAGES: ReadonlyArray<{ title: string; href: Href; icon: ComponentType<IconProps> }> = [
  { title: "Repository", href: "/settings/repository", icon: IconSettings2 },
  { title: "Skills", href: "/settings/skills", icon: IconSparkles },
  { title: "App", href: "/settings/app", icon: IconTerminal2 },
  { title: "Tabs", href: "/settings/tabs", icon: IconLayoutGrid },
  { title: "Secrets", href: "/settings/secrets", icon: IconVariable },
  { title: "Snapshots", href: "/settings/snapshots", icon: IconCamera },
  { title: "MCP Config", href: "/settings/mcp-config", icon: IconPlug },
];

export const APP_SETTINGS_ENTRY = {
  title: "App settings",
  href: "/settings/app-settings",
  icon: IconAdjustmentsHorizontal,
} satisfies { title: string; href: Href; icon: ComponentType<IconProps> };

export const HOME_PAGES = {
  codebases: { title: "Codebases", href: "/settings/codebases", icon: IconFolders },
  artifacts: { title: "Artifacts", href: "/settings/artifacts", icon: IconLayoutDashboard },
  whatsNew: { title: "What's New", href: "/settings/whats-new", icon: IconSparkles },
  feedback: { title: "Feedback", href: "/settings/feedback", icon: IconThumbUp },
} satisfies Record<string, { title: string; href: Href; icon: ComponentType<IconProps> }>;
