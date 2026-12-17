# Phone Sessions: search button in the header

- Board view of the Sessions tab no longer shows the always-visible "Search tasks..." bar.
- A search icon button now sits in the header, left of the options button. Tap it to show the search field, focused, in the old place.
- The field hides when it is empty and loses focus, or when the clear button is tapped. It stays while a query is active.
- The List view had no search bar, so it is unchanged. Web is unchanged.

## Phone Projects tab, same header

- The "All apps" app filter row is gone. The list always shows every app. "Group by" and "Sort apps" stay (grouping by app still works without the filter).
- "Search projects..." is a header search icon button with the same reveal behaviour as Sessions. Both tabs share `HeaderSearchButton` and `HeaderSearchField`.
- The round "View options" button (settings icon) is now a header options button with the Sessions icon, opening the same sheet.
- The row under the header that held search and options is gone.
- "New project" no longer pre-selects an app from the filter. The new-project screen picks its own.

## Phone board column headers, as web

- Each column header on the Sessions Board and the project Tasks board is now the web badge: an outlined pill with the status icon, label and count, in the status colour and fill. The label and count were plain muted text before.
- "Run" on To Do stays at the right end of the header.
- Fill colours (`statusProgressBg`, `statusCodeReviewBg`, `statusBusinessReviewBg`, `statusDoneBg`, `statusCancelledBg`, `warningBg`) are new `EVA_THEME` tokens in `@eva/shared`, copied from `globals.css`. Icons and text colours already came from `statusAppearance`. The icons themselves stay per app, as the tabler packages differ.
