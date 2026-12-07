# Phone Sessions Board: side-by-side kanban columns

- The Board now matches the project Tasks board on the phone: a column per shown status, in workflow order, side by side in a horizontal scroller that snaps one column at a time. Each column is 82% of the screen wide, on a muted rounded panel, with its label and count and its own vertical list of cards.
- The status chip row (one status at a time) and its saved pick (`quickTaskBoardStatus`) are gone.
- Each column still pages on its own: "Load more", or scrolling to its end, loads its next page. To Do keeps its drafts at the top and "Run" (Run All) in its header. Long-press menus and select mode work as before.
- The column shell (`BoardScroller`, `BoardColumn` in `apps/mobile/src/ui/BoardColumns.tsx`) is shared by the project Tasks board and the Sessions Board.
- No swipe conflict: the Sessions tab has no tab-level pager, and quick task cards have no swipe action.
