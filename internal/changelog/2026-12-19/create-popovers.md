# New document and new automation open a popover, not a modal

## Before
- "New" in the Documents and Automations sidebars, and on an app's Automations page, opened a modal with a title field and an app picker. The document modal also switched to a PRD upload and paste form.

## After
- "New" opens a small popover under the button: title, app picker (with more than one app) and Create. Enter creates, Esc closes. One shared `CreatePopover` serves both, wrapped by `NewDocumentPopover` and `NewAutomationPopover`.
- The document popover has an "Upload PRD…" link that closes it and opens an Upload PRD dialog (file upload or paste) for the app picked in the popover.
- The app's Automations page "New" button uses the same popover, starting on that page's app.
- `NewAutomationDialog` and `CreateDocumentDialog` are gone; `NewDocumentDialog` (used by a chat's Documents tab) drops its unused `extra`, `alternate`, `appPicker` and `busy` props.
