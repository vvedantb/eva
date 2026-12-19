# Split app settings from your settings

## Before
- One Settings panel held both app and personal settings, switched by an App/You toggle; the rail gear opened app settings first.
- The user disliked the two kinds of settings sharing one place.

## After
- Web: the rail gear is now "App settings" and only opens app settings; the App/You toggle is gone.
- Web: your settings open from a new "Settings" item in the avatar account menu.
- Web: the panel title reads "App settings" or "Settings" depending on which side you are on.
- Web: in simple view the gear is hidden, because app settings are hidden there; your settings stay in the account menu.
- Phone: the Settings screen no longer lists app pages; one "App settings" row opens them on their own screen.

## Decisions
- Chose the account menu for personal settings (option D) because the gear already landed on app settings and the rail stays the same size.
- Rejected a second rail icon for app settings (B): two settings icons side by side are easy to confuse.
- Rejected a gear on each app row (A): the user ruled it out after seeing mockups.
- Rejected a settings tab inside an app view (C): Eva has no per-app page to hold the tab.
- The account menu gets one "Settings" item, not a list of pages, because it already has a dark mode toggle and stays short.
- Sidebar flags now carry `settingsPanel: "app" | "user" | null` instead of a boolean, so the title and panel key follow the kind.

## Follow-ups
- No rail item shows as active on your settings pages; the avatar has no active state.
