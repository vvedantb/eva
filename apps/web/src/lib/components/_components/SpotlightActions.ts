import {
  IconCircleHalf,
  IconDeviceDesktop,
  IconKeyboard,
  IconLayoutSidebar,
  IconMoon,
  IconSettings,
  IconSun,
  IconTerminal2,
} from "@vvedantb/ui/icons";
import type { SpotlightIcon } from "@/lib/components/_components/spotlightGroups";
import type { ThemeMode } from "@/lib/hooks/useThemeMode";
import type { ShortcutId } from "@/lib/hotkeys/registry";

export interface SpotlightAction {
  id: string;
  title: string;
  keywords: string;
  icon: SpotlightIcon;
  shortcutId?: ShortcutId;
  run: () => void;
}

interface SpotlightActionDeps {
  navigate: (href: string) => void;
  openNewWork: () => void;
  toggleSidebar: () => void;
  setTheme: (mode: ThemeMode) => void;
  openShortcutsCheatsheet: () => void;
}

const THEME_ACTIONS: Array<{ mode: ThemeMode; label: string; icon: SpotlightIcon }> =
  [
    { mode: "light", label: "Light", icon: IconSun },
    { mode: "dark", label: "Dark", icon: IconMoon },
    { mode: "neutral", label: "Neutral", icon: IconCircleHalf },
    { mode: "system", label: "System", icon: IconDeviceDesktop },
  ];

export function buildSpotlightActions(
  deps: SpotlightActionDeps,
): SpotlightAction[] {
  const actions: SpotlightAction[] = [
    {
      id: "new-work",
      title: "New",
      keywords: "create start session task chat agent",
      icon: IconTerminal2,
      shortcutId: "newQuickTask",
      run: deps.openNewWork,
    },
  ];

  actions.push({
    id: "toggle-sidebar",
    title: "Toggle sidebar",
    keywords: "collapse expand hide show navigation",
    icon: IconLayoutSidebar,
    shortcutId: "toggleSidebar",
    run: deps.toggleSidebar,
  });

  for (const theme of THEME_ACTIONS) {
    actions.push({
      id: `theme-${theme.mode}`,
      title: `Theme: ${theme.label}`,
      keywords: "appearance dark light colour color mode",
      icon: theme.icon,
      run: () => deps.setTheme(theme.mode),
    });
  }

  actions.push(
    {
      id: "open-shortcut-settings",
      title: "Open shortcuts",
      keywords: "settings rebind keyboard keys customise",
      icon: IconSettings,
      run: () => deps.navigate("/settings/shortcuts"),
    },
    {
      id: "shortcuts-cheatsheet",
      title: "Keyboard shortcuts",
      keywords: "cheatsheet keys help hotkeys",
      icon: IconKeyboard,
      shortcutId: "showShortcuts",
      run: deps.openShortcutsCheatsheet,
    },
  );

  return actions;
}

export function filterSpotlightActions(
  actions: SpotlightAction[],
  query: string,
): SpotlightAction[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) return actions;
  return actions.filter((action) =>
    `${action.title} ${action.keywords}`.toLowerCase().includes(normalized),
  );
}
