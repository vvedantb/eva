# Smaller session and workflow reads

- Sessions skips unstarted work and archived rows when loading the live list. Changing profile preferences no longer refreshes the whole list.
- Chat workflows reuse prepared prompts and pass a reference to large activity logs. The full output stays available when a reply is expanded.
- The Board on web and mobile counts fully loaded columns from the rows already on screen.
- Automation history loads saved tool output when a run is expanded. Recent runs keep their original logs separately from the list.
- Pull request checks read only documents enrolled in browser tests and look up prior runs by commit.
