import {
  IconActivity,
  IconCamera,
  IconChartBar,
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

/**
 * The Settings screen's pages, in the web Settings panel's "You" order and
 * names (`GLOBAL_SETTINGS_NAV`), with its icons, and Teams (the web's
 * Teams page) after Connections. Theme and Notifications sit on the Settings
 * screen itself; Shortcuts is keyboard only.
 */
export const SETTINGS_PAGES: ReadonlyArray<{ title: string; href: Href; icon: ComponentType<IconProps> }> = [
  { title: "Personalisation", href: "/settings/personalisation", icon: IconUserCog },
  { title: "Accounts", href: "/settings/accounts", icon: IconKey },
  { title: "Connections", href: "/settings/connections", icon: IconPlug },
  { title: "Grok Bot", href: "/settings/grok-bot", icon: IconRobot },
  { title: "Teams", href: "/settings/teams", icon: IconUsers },
  { title: "Sandboxes", href: "/settings/sandboxes", icon: IconServerBolt },
  { title: "Sandbox status", href: "/settings/sandbox-status", icon: IconActivity },
  { title: "Experimental", href: "/settings/experimental", icon: IconFlask },
];

/** An app's settings (the web panel's "App" tab), in its order and names, each with its own app picker. */
export const APP_SETTINGS_PAGES: ReadonlyArray<{ title: string; href: Href; icon: ComponentType<IconProps> }> = [
  { title: "Repository", href: "/settings/repository", icon: IconSettings2 },
  { title: "Skills", href: "/settings/skills", icon: IconSparkles },
  { title: "App", href: "/settings/app", icon: IconTerminal2 },
  { title: "Tabs", href: "/settings/tabs", icon: IconLayoutGrid },
  { title: "Env Variables", href: "/settings/env-variables", icon: IconVariable },
  { title: "Snapshots", href: "/settings/snapshots", icon: IconCamera },
  { title: "MCP Config", href: "/settings/mcp-config", icon: IconPlug },
  { title: "Usage", href: "/settings/usage", icon: IconChartBar },
];

/** The web home sidebar's pages (`HOME_NAV`): Codebases, Artifacts, What's New (with its unread dot) and Feedback. */
export const HOME_PAGES = {
  codebases: { title: "Codebases", href: "/settings/codebases", icon: IconFolders },
  artifacts: { title: "Artifacts", href: "/settings/artifacts", icon: IconLayoutDashboard },
  whatsNew: { title: "What's New", href: "/settings/whats-new", icon: IconSparkles },
  feedback: { title: "Feedback", href: "/settings/feedback", icon: IconThumbUp },
} satisfies Record<string, { title: string; href: Href; icon: ComponentType<IconProps> }>;
