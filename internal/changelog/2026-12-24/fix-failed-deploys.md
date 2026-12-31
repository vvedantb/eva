# Eva can fix a failed production deploy

- New built-in automation, "Fix failed deploys". When a Vercel deploy of the default branch fails, Eva starts a session that reads the build log, fixes the cause and opens a PR. She never merges it. Install it from the Automations Hub.
- It waits two minutes, then looks again. It does nothing if the deploy recovered or a newer one started, or if someone cancelled the deploy.
- Vercel projects are told apart by the deployment URL. Two projects can report under one status name, and then a success hides the other's failure.
- One fix session per Vercel project at a time. An unfinished one stops holding back the next after 24 hours, so an old session cannot hide a new failure.
- Needs the GitHub App to have "Commit statuses" read access and the "Status" event.
