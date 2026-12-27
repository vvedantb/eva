export const APP_TAB_ICON_NAMES = [
  "IconLayoutGrid",
  "IconDatabase",
  "IconTable",
  "IconComponents",
  "IconWorld",
  "IconTerminal2",
  "IconCode",
  "IconServer",
  "IconCloud",
  "IconChartBar",
  "IconActivity",
  "IconBook",
  "IconMail",
  "IconBug",
  "IconFlask",
  "IconPalette",
  "IconPhoto",
  "IconUsers",
  "IconLock",
  "IconCreditCard",
  "IconShoppingCart",
  "IconSettings",
  "IconWebhook",
  "IconBolt",
] as const;
export type AppTabIconName = (typeof APP_TAB_ICON_NAMES)[number];

export const DEFAULT_APP_TAB_ICON: AppTabIconName = "IconLayoutGrid";

export const APP_TAB_ICON_LABELS: Record<AppTabIconName, string> = {
  IconLayoutGrid: "App",
  IconDatabase: "Database",
  IconTable: "Table",
  IconComponents: "Components",
  IconWorld: "Website",
  IconTerminal2: "Terminal",
  IconCode: "Code",
  IconServer: "Server",
  IconCloud: "Cloud",
  IconChartBar: "Chart",
  IconActivity: "Activity",
  IconBook: "Docs",
  IconMail: "Mail",
  IconBug: "Bug",
  IconFlask: "Lab",
  IconPalette: "Design",
  IconPhoto: "Image",
  IconUsers: "People",
  IconLock: "Lock",
  IconCreditCard: "Payments",
  IconShoppingCart: "Shop",
  IconSettings: "Settings",
  IconWebhook: "Webhook",
  IconBolt: "Bolt",
};

const RENAMED_ICONS: ReadonlyMap<string, AppTabIconName> = new Map([
  ["IconBrandSupabase", "IconDatabase"],
  ["IconBrandStorybook", "IconComponents"],
]);

export function appTabIconName(stored: string): AppTabIconName {
  return APP_TAB_ICON_NAMES.find((name) => name === stored) ?? RENAMED_ICONS.get(stored) ?? DEFAULT_APP_TAB_ICON;
}
