# One Settings panel with App and You tabs

- The rail gear opens one Settings panel with segmented "App | You" tabs. App comes first, because it is used most. The repo sidebar loses its Settings link, so it now holds only Ship.
- App shows one app's settings, with an app picker (the shared `AppFilter`, without "All apps"). Switching app keeps the same page, for example Env Variables. You shows the user's own settings.
- The URL picks the tab: an app's `/settings/...` is App, root `/settings/...` is You. Both are plain links, so there is no tab state. The gear opens the current app's settings, or the first app's; in simple view or with no apps it opens the user's settings.
- The drill-down "context sidebar" (`contextSidebarModes`, `getInitialContextSidebarMode`, the back-arrow header) only served app Settings, so it is gone. `appSettingsHref` lives in `repoUrl`.
