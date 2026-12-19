# Phone Automations: one flat list, and app pickers where you create

## Before
- The phone Automations and Documents tabs picked one app with a repo picker (`RepoSection`). The "+" buttons and the Automations Hub used that app.
- Each automation row started with a green or grey enabled dot.

## After
- The Automations tab shows every app's automations in one list, newest first (`AutomationsSection`, `sortSessionsForSidebar` with "created_at", the web's default). Each row starts with its app's logo (`AppMark`). A paused automation's title is muted, as on the web.
- With no repo picker on any tab, each create flow picks its own app:
  - New Automation from the tab (`useNewAutomation()` with no app) shows a repo picker in the dialog. It opens on the last picked app.
  - New Document (`/doc/new`) shows a repo picker above the title. It opens on the last picked app.
  - The Automations Hub shows a repo picker beside "n of m installed".
- `RepoSection` is deleted; nothing uses it.
