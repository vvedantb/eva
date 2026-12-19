# Automations: one flat list and a pinned "New" button with an app picker

## Before
- The Automations rail grouped automations by app (`GlobalAutomationGroup`). Each group had a "+" that opened that app's Automations page. Each row started with a green or grey enabled dot.
- The options menu had Sort apps, Sort automations and Visible automations.

## After
- The rail shows one list of every app's automations, sorted by Sort automations (`GlobalAutomationsSidebar`). Each row starts with its app's logo. A paused automation's title is muted.
- The rail has the pinned "New" button (`SidebarPanelPinned`, `pinnedSection`). It opens `NewAutomationDialog`, which has an app picker and opens on the last picked app. The app's Automations page "New" button uses the same dialog and opens on that page's app.
- The options menu keeps only Sort automations. `appSortOrder`, `automationPreviewCount` and the app-group open state are gone from the settings.
- The empty `/automations` page shows only "Select an automation".
