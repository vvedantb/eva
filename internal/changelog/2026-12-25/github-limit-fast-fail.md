# Fail at once when GitHub's hourly limit is used up

## Before
- Octokit slept until the limit reset, up to an hour. Two pull request pages hung for 300 s and 302 s.
- Convex killed background work in the middle of that sleep, so its error handling never ran. A PR check held its claim for 11 minutes.

## After
- Eva waits only when the limit resets within 10 seconds. Otherwise the call fails after one request.
- The review pages, merge, and PR creation say "GitHub's limit is used up. Try again in 12 minutes." on web and mobile.
- A review page no longer shows "no checks", reviews or commits when the limit stopped the read.
- An automatic merge that meets the limit tries again later. It no longer says that GitHub refused the merge.
- A PR watch checks again after the reset, and the limit does not end the watch.
- A repo sync that meets the limit stops. It does not take the repo to have no apps, which would delete them.

## Decisions
- The message gives minutes, because the server does not know the reader's time zone.
- GitHub's secondary limit behaves as before: one retry after the wait GitHub asks for.
- A pull request title change that meets the limit is logged and not retried. The next rename sends the title again.
