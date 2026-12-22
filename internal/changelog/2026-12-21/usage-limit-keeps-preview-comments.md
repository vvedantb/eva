# Usage limits no longer lose preview comments

- `findUsageLimitHold` looks past user messages sent after the failure. A project chat shows them at once (instant send), which used to end the hold, so the next comment ran a turn that failed again.
- Resume comes 1 minute after the reset, not 8. A reset clock that passed in the last hour means "retry in 2 minutes", not "tomorrow", so an early retry cannot park the chat for a day.
- `claimUsageLimitedComments`: a new main-chat turn (queue start, account retry) takes over the comments of the usage-limited turns before it. The comment then gets the turn's reply, its task link and the coordinator's `<reply to>` hint.
- The coordinator wake lists every open comment sent to a task; the cap of 5 is gone.
- Comment cards on web, phone and the Eva Preview tab say "Usage limit reached. Resumes at HH:MM UTC" while the chat waits. The in-sandbox comments bundle needs a rebuild to show it; that build is over its gzip budget on main.
