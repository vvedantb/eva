# A computer tries a failed start step again before it saves its copy

A person's computer prepares an app once: it installs the packages, starts the local services and loads the data. When a public image registry refused one image for some seconds ("toomanyrequests"), the app's database did not start. The step that loads the data then had no database. Eva saved the copy without that data, and every later chat started without it for a week.

- A `start` command that fails there now gets two more tries, a minute apart. Before each try, Eva starts the background commands that failed again (`startupLinesWithRetry` in `_sandbox_runtime/helpers.ts`). A `seed` command still runs once, because a second run could load data twice. A preparation that already took 45 minutes gets no new try, because its time is limited.
- A copy that lacks something is prepared again after a day, not after a week (`forNewChat` in `computerSnapshots.ts`).
- Copies made before this change are prepared again once, because one of them can lack data. Chats use the old copy until then.
