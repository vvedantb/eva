# Phone Sessions tab: one view switch, Board is kanban only

- The List | Board pills and the sideways swipe between them are gone. The header options menu has a "View" page (List or Board, from `RAIL_SECTION_VIEWS` and `RAIL_VIEW_LABELS`) and shows in both views.
- The List options (group, sorts, only mine, visible threads) show in the menu only in the List view. The Board keeps its sort and filters in its own toolbar, so nothing shows twice.
- `?section=` and `lastTabSection` still hold the view, so links, back presses and a fresh launch keep it.
- The Board's Rows | Columns switch is gone. The Board always shows the kanban: a status chip row with counts and one status at a time. The `quickTaskBoardLayout` and `quickTaskStatusesClosed` device settings are no longer read.
- To Do's "Run" (Run All) moves from the removed status header to the top of the To Do list.
