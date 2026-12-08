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
