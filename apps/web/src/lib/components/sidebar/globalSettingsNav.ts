import {
  IconActivity,
  IconBell,
  IconCode,
  IconDeviceLaptop,
  IconFlask,
  IconKey,
  IconKeyboard,
  IconPalette,
  IconServerBolt,
  IconUserCog,
} from "@tabler/icons-react";
import { GrokMark } from "@/lib/components/grokBot/GrokMark";

export const GLOBAL_SETTINGS_NAV = [
  {
    name: "Theme",
    href: "/settings/theme",
    icon: IconPalette,
  },
  {
    name: "Personalisation",
    href: "/settings/personalisation",
    icon: IconUserCog,
  },
  {
    name: "Shortcuts",
    href: "/settings/shortcuts",
    icon: IconKeyboard,
  },
  {
    name: "Accounts",
    href: "/settings/accounts",
    icon: IconKey,
  },
  {
    name: "Grok Bot",
    href: "/settings/grok-bot",
    icon: GrokMark,
  },
  {
    name: "Notifications",
    href: "/settings/notifications",
    icon: IconBell,
  },
  {
    name: "Computers",
    href: "/settings/computers",
    icon: IconDeviceLaptop,
  },
  {
    name: "Sandboxes",
    href: "/settings/sandboxes",
    icon: IconServerBolt,
  },
  {
    name: "Sandbox status",
    href: "/settings/sandbox-status",
    icon: IconActivity,
  },
  {
    name: "Experimental",
    href: "/settings/experimental",
    icon: IconFlask,
  },
] as const;

export const GLOBAL_SETTINGS_TESTING = {
  name: "Testing",
  href: "/testing",
  icon: IconCode,
} as const;

export const USER_SETTINGS_HREF = GLOBAL_SETTINGS_NAV[0].href;
