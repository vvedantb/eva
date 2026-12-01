import { IconActivity, IconFlask, IconKey, IconPlug, IconServerBolt, IconUserCog, type IconProps } from "@tabler/icons-react-native";
import type { Href } from "expo-router";
import type { ComponentType } from "react";

/**
 * The Settings screen's pages, in the web Settings panel's "You" order and
 * names (`GLOBAL_SETTINGS_NAV`), with its icons. Theme and Notifications sit
 * on the Settings screen itself; Shortcuts is keyboard only.
 */
export const SETTINGS_PAGES: ReadonlyArray<{ title: string; href: Href; icon: ComponentType<IconProps> }> = [
  { title: "Personalisation", href: "/settings/personalisation", icon: IconUserCog },
  { title: "Accounts", href: "/settings/accounts", icon: IconKey },
  { title: "Connections", href: "/settings/connections", icon: IconPlug },
  { title: "Sandboxes", href: "/settings/sandboxes", icon: IconServerBolt },
  { title: "Sandbox status", href: "/settings/sandbox-status", icon: IconActivity },
  { title: "Experimental", href: "/settings/experimental", icon: IconFlask },
];
