# Done sessions always show on the board

- Marking a personal session as Done puts it on the board, however it becomes Done. It stays there if you reopen it.
- A Done session has no Remove from Board.
- After the deploy, run `npx convex run dataMigrations:showDoneSessionsOnBoard --prod` once for sessions that were already Done.
