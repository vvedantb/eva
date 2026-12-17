# Phone Sessions tab: one options button, Board is kanban only

- The List | Board pills and the sideways swipe between them are gone. One header button (the web `IconAdjustmentsHorizontal` options trigger) holds the view and that view's options, in both views.
- List view: View, then the list options (group, sorts, only mine, visible threads).
- Board view: View, App (the app filter, which no longer sits under the title), Import from Linear, sort and filters. The old toolbar gear is gone; the search field stays in the page. `QuickTasksSection` now owns the filters and columns above the list, so the header menu can read them, and it draws the header in every state (loading, no repos, empty).
- Board filters now stay when the app changes; before, a remount reset them.
- `?section=` and `lastTabSection` still hold the view, so links, back presses and a fresh launch keep it.
- The Board's Rows | Columns switch is gone. The Board always shows the kanban: a status chip row with counts and one status at a time. To Do's "Run" (Run All) sits at the top of the To Do list.
- The Sessions header has no Search button or Settings gear. Settings opens only from the Inbox header. Global search is on the Inbox and Reviews headers (`SearchButton`).
