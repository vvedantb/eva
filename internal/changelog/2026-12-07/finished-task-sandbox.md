# A finished task frees its sandbox; its status stays

- A quick task or project task that becomes Done or Cancelled stops its sandbox and deletes it after the 48-hour grace period. The task keeps its status and its place on the board.
- A Run on a Done or Cancelled task reopens it: the delete is cancelled and the task's close times clear (`startTaskRunTurn` skipped both before).
- A plain message in a finished task's chat holds off the delete while the reply runs; when it ends, the 48-hour grace starts again. The status does not change.
- Owners who turned off automatic archiving keep the sandbox, as for sessions.
