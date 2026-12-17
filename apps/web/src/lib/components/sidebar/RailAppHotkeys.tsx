import { useNavigate } from "@tanstack/react-router";
import { useHotkey } from "@tanstack/react-hotkeys";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import { useShortcutBinding } from "@/lib/hotkeys/useShortcut";
import { SHORTCUT_DEFS, deriveSlotHotkey } from "@/lib/hotkeys/registry";
import { isAppSettingsPath } from "@/lib/components/sidebar/sidebarPanelState";
import { appSettingsHref, hrefToNavigateOptions } from "@/lib/utils/repoUrl";
import {
  PROJECTS_BOARD_PATH,
  PROJECTS_TIMELINE_PATH,
  SESSIONS_BOARD_PATH,
} from "@/lib/components/sidebar/railViewPaths";

const HOTKEY_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const APP_FILTER_PAGES = [
  PROJECTS_BOARD_PATH,
  PROJECTS_TIMELINE_PATH,
  SESSIONS_BOARD_PATH,
  "/stats",
  "/today",
];

function RailAppHotkey({
  slot,
  repo,
  pathname,
  onPick,
  onNavigate,
}: {
  slot: (typeof HOTKEY_SLOTS)[number];
  repo: RepoWithLogo | undefined;
  pathname: string;
  onPick: (appId: string) => void;
  onNavigate: () => void;
}) {
  const navigate = useNavigate();
  const binding = useShortcutBinding("jumpToApp");
  const slotHotkey = deriveSlotHotkey(binding, slot);

  useHotkey(
    slotHotkey ?? SHORTCUT_DEFS.jumpToApp.defaultHotkey,
    (e) => {
      if (!repo) return;
      e.preventDefault();
      onPick(repo._id);
      onNavigate();
      if (isAppSettingsPath(pathname)) {
        void navigate(hrefToNavigateOptions(appSettingsHref(repo)));
      } else if (!APP_FILTER_PAGES.includes(pathname)) {
        void navigate({ to: PROJECTS_BOARD_PATH });
      }
    },
    { enabled: repo !== undefined && slotHotkey !== null },
  );

  return null;
}

/**
 * The "Pick app 1–9" shortcut (Alt+1–9 by default) picks an app in the shared
 * app filter. On a page with the filter (Projects, Board, Stats, Today)
 * that is all; on an app's
 * Settings it opens that app's Settings; anywhere else it opens Projects.
 * Slots beyond the app count are inert, so the browser's own tab shortcuts
 * still work there.
 */
export function RailAppHotkeys({
  repos,
  pathname,
  onPick,
  onNavigate,
}: {
  repos: RepoWithLogo[];
  pathname: string;
  onPick: (appId: string) => void;
  onNavigate: () => void;
}) {
  return (
    <>
      {HOTKEY_SLOTS.map((slot) => (
        <RailAppHotkey
          key={slot}
          slot={slot}
          repo={repos[slot - 1]}
          pathname={pathname}
          onPick={onPick}
          onNavigate={onNavigate}
        />
      ))}
    </>
  );
}
