# Sessions → Board fills the screen

- The Board page (`/sessions/board`) is now a full-height page like Quick Tasks and Projects, so the kanban columns scroll on their own and load more as you reach their end. Before, the whole page scrolled and the columns' infinite scroll never triggered.
- Cause: `/sessions/board` was missing from the full-height page list in `routes/_global.tsx`; it now reuses `SESSIONS_BOARD_PATH`.
