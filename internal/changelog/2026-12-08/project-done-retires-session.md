# Mark as Done retires a project's coordinator session

- Mark as Done on a project now stops its coordinator sandbox and starts the 48h delete grace, as Delete does.
- Reopen, a new task in the project, or a message in its coordinator chat reopens the project and brings the session back. The pending delete is cancelled.
- A message reopens a Done project through the same rule as a done session (`reopenDoneSession`, from #1837). Opening the project page does not reopen it.
- Backend: `reopenProject` moved to `_projects/completion.ts` and now schedules `syncProjectSessionLifecycle`. `projectRetiresSession` holds the retire rule (deleted or Done).
