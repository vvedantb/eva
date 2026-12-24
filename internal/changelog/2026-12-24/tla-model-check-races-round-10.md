# Five more races found with TLA-ts model checking, round 10

- A pull request you just merged no longer reads as open on its hover card, or for the next person who opens it. Merging now clears the cached copy.
- A page load that started before a merge, an edit or a reload no longer puts the old pull request or diff back on screen (`putNewerResult`).
- A plan or to-do update that runs beside a long command no longer marks that command as finished, writes its own result on it, or lets the "no output" timeout stop the turn while the command runs.
- A routine that checks for new review comments no longer misses a comment that was recorded just after the routine ran.
- Files an agent sends on with a message or a new session stay when a later step of that call fails.
